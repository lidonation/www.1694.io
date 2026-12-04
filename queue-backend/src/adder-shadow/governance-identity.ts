import { bech32 } from 'bech32';
import { shadowSchema } from './shadow-store';

/**
 * Adder 0.47 certificates use CIP-105 IDs; gouroboros 0.219 voters use tagged IDs.
 * Tagged headers: 0x22 key hash, 0x23 CIP-129 script hash, and 0x33, the script header
 * gouroboros `Voter.String()` actually emits (non-standard; see the #558 spec).
 */
export function drepCredentialKey(
  id: string,
  claimedHash: string,
): string | null {
  if (id !== id.toLowerCase()) return null;
  try {
    const { prefix, words } = bech32.decode(id, 100);
    const bytes = Buffer.from(bech32.fromWords(words));
    let kind: string;
    let hash: string;
    if (
      bytes.length === 28 &&
      (prefix === 'drep' || prefix === 'drep_script')
    ) {
      kind = prefix === 'drep' ? 'KeyHash' : 'ScriptHash';
      hash = bytes.toString('hex');
    } else if (
      bytes.length === 29 &&
      prefix === 'drep' &&
      [0x22, 0x23, 0x33].includes(bytes[0])
    ) {
      kind = bytes[0] === 0x22 ? 'KeyHash' : 'ScriptHash';
      hash = bytes.subarray(1).toString('hex');
    } else return null;
    return hash === claimedHash ? `${kind}:${hash}` : null;
  } catch {
    return null;
  }
}

/** Equivalent checksum-validated decoder for indexed SQL joins, without an extension/beta build. */
export function governanceIdentityDdl(schema: string): string {
  const s = shadowSchema(schema);
  return `CREATE OR REPLACE FUNCTION ${s}.read_drep_identity(ident text,claimed_hash text) RETURNS text
    LANGUAGE plpgsql IMMUTABLE STRICT AS $identity$
    DECLARE alphabet constant text := 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
      generators constant bigint[] := ARRAY[996825010,642813549,513874426,1027748829,705979059];
      hrp text; data text; checksum bigint:=1; value integer; top bigint;
      values_to_check integer[]:=ARRAY[]::integer[]; words integer[]:=ARRAY[]::integer[];
      i integer; j integer; accumulator bigint:=0; bits integer:=0; decoded text:=''; kind text; header text;
    BEGIN
      IF ident !~ '^(drep|drep_script)1[qpzry9x8gf2tvdw0s3jn54khce6mua7l]+$' OR length(ident)>100 THEN RETURN NULL; END IF;
      hrp:=split_part(ident,'1',1); data:=substring(ident FROM length(hrp)+2);
      IF length(data)<6 THEN RETURN NULL; END IF;
      FOR i IN 1..length(hrp) LOOP values_to_check:=array_append(values_to_check,ascii(substring(hrp,i,1))>>5); END LOOP;
      values_to_check:=array_append(values_to_check,0);
      FOR i IN 1..length(hrp) LOOP values_to_check:=array_append(values_to_check,ascii(substring(hrp,i,1))&31); END LOOP;
      FOR i IN 1..length(data) LOOP
        value:=strpos(alphabet,substring(data,i,1))-1;
        values_to_check:=array_append(values_to_check,value);
        IF i<=length(data)-6 THEN words:=array_append(words,value); END IF;
      END LOOP;
      FOREACH value IN ARRAY values_to_check LOOP
        top:=checksum>>25; checksum:=((checksum&33554431)<<5)#value;
        FOR j IN 0..4 LOOP IF ((top>>j)&1)=1 THEN checksum:=checksum#generators[j+1]; END IF; END LOOP;
      END LOOP;
      IF checksum<>1 THEN RETURN NULL; END IF;
      FOREACH value IN ARRAY words LOOP
        accumulator:=((accumulator<<5)|value)&4095; bits:=bits+5;
        WHILE bits>=8 LOOP bits:=bits-8; decoded:=decoded||lpad(to_hex((accumulator>>bits)&255),2,'0'); END LOOP;
      END LOOP;
      IF bits>=5 OR ((accumulator<<(8-bits))&255)<>0 THEN RETURN NULL; END IF;
      IF length(decoded)=56 AND hrp IN ('drep','drep_script') THEN
        kind:=CASE hrp WHEN 'drep' THEN 'KeyHash' ELSE 'ScriptHash' END;
      ELSIF length(decoded)=58 AND hrp='drep' THEN
        header:=substring(decoded,1,2);
        -- 22 key, 23 CIP-129 script, 33 gouroboros Voter.String() script header.
        IF header NOT IN ('22','23','33') THEN RETURN NULL; END IF;
        kind:=CASE header WHEN '22' THEN 'KeyHash' ELSE 'ScriptHash' END; decoded:=substring(decoded,3);
      ELSE RETURN NULL; END IF;
      IF decoded<>claimed_hash THEN RETURN NULL; END IF;
      RETURN kind||':'||decoded;
    END $identity$;`;
}
