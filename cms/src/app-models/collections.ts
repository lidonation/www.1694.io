import type { CollectionConfig, Field } from 'payload';
import { offchainConfig } from '../external-models/offchain';
import { allow, deny, staffRole } from '../policy';
import { fieldType } from './query';
import { appModels, type AppModel } from './registry';

const configured = offchainConfig() !== null;

function collection({ slug, label, group, description, title, columns, key }: AppModel): CollectionConfig {
  // When the id column is the whole key, the document id already shows it.
  const repeatsId = (field: string) => field === 'recordId' && key.length === 1 && key[0] === 'id';
  const searchable = columns.filter((column) => fieldType(column) === 'text').map(({ field }) => field);
  const listed = columns.filter((column) => fieldType(column) !== 'json').map(({ field }) => field).filter((field) => !repeatsId(field));
  return {
    slug,
    labels: { singular: label, plural: label },
    timestamps: false,
    lockDocuments: false,
    disableDuplicate: true,
    admin: {
      group,
      description,
      useAsTitle: title,
      defaultColumns: [...new Set([title, ...listed])].slice(0, 6),
      listSearchableFields: searchable.length ? searchable.slice(0, 4) : undefined,
      hidden: ({ user }) => !configured || staffRole(user as never) !== 'operator',
    },
    access: { read: allow('operator'), create: deny, update: deny, delete: deny },
    fields: [
      { name: 'id', type: 'text', required: true, admin: { readOnly: true } },
      ...columns.map((column) => ({
        name: column.field, type: fieldType(column), label: column.name,
        admin: {
          readOnly: true, hidden: repeatsId(column.field),
          ...fieldType(column) === 'date' && { date: { pickerAppearance: 'dayAndTime' } },
        },
      }) as Field),
    ],
  };
}

export const appCollections = appModels.map(collection);
