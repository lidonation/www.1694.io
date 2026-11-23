import { bech32 } from 'bech32';
import { Brackets, SelectQueryBuilder } from 'typeorm';
import { Note } from 'src/entities/note.entity';
import { Signature } from 'src/entities/signatures.entity';
import { NoteReader } from './note-reader.contract';

export function delegatedDrepIds(id?: string): string[] {
  if (!id) return [];
  try {
    const { prefix, words } = bech32.decode(id, 1000);
    const bytes = Buffer.from(bech32.fromWords(words));
    let hash: Buffer;
    let script: boolean;
    if (bytes.length === 28 && ['drep', 'drep_script'].includes(prefix)) {
      hash = bytes;
      script = prefix === 'drep_script';
    } else if (
      prefix === 'drep' &&
      bytes.length === 29 &&
      [0x22, 0x23].includes(bytes[0])
    ) {
      hash = bytes.subarray(1);
      script = bytes[0] === 0x23;
    } else {
      return [];
    }
    return [
      bech32.encode(script ? 'drep_script' : 'drep', bech32.toWords(hash)),
      bech32.encode(
        'drep',
        bech32.toWords(
          Buffer.concat([Buffer.from([script ? 0x23 : 0x22]), hash]),
        ),
      ),
    ];
  } catch {
    return [];
  }
}

export function noteOwnerQuery(
  stakeKey: string,
  builder: SelectQueryBuilder<Note>,
) {
  return builder
    .subQuery()
    .select('1')
    .from(Signature, 'reader_signature')
    .where('reader_signature.drep = note.drep')
    .andWhere('reader_signature.stakeKey = :readerStakeKey', {
      readerStakeKey: stakeKey,
    });
}

export function noteVisibility(
  reader: NoteReader,
  builder: SelectQueryBuilder<Note>,
): Brackets {
  return new Brackets((query) => {
    query.where('note.visibility = :everyone', { everyone: 'everyone' });
    if (!reader.stakeKey) return;
    const signature = builder
      .subQuery()
      .select('1')
      .from(Signature, 'reader_signature')
      .where('reader_signature.drep = note.drep');
    query.orWhere(
      `note.visibility IN (:...restricted) AND EXISTS ${noteOwnerQuery(reader.stakeKey, builder).getQuery()}`,
      { restricted: ['delegators', 'myself'], readerStakeKey: reader.stakeKey },
    );
    if (reader.delegatedDrepIds.length) {
      query.orWhere(
        `note.visibility = :delegators AND EXISTS ${signature
          .clone()
          .andWhere(
            '(reader_signature.voterId IN (:...delegatedDrepIds) OR reader_signature.drep_bech32 IN (:...delegatedDrepIds))',
          )
          .getQuery()}`,
        { delegators: 'delegators', delegatedDrepIds: reader.delegatedDrepIds },
      );
    }
  });
}

export function noteReadId(value: string | number): number {
  const id = Number(value);
  if (
    !/^\d+$/.test(String(value)) ||
    !Number.isSafeInteger(id) ||
    id < 1 ||
    id > 2147483647
  )
    return null;
  return id;
}
