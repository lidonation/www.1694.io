import React from 'react';
import DatabaseNullIcon from '../atoms/svgs/DatabaseNullIcon';

type RecordsNotFoundProps = {
  message?: string;
};

function RecordsNotFound({ message }: RecordsNotFoundProps) {
  return (
    <div className="p-space-7 rounded-medium flex w-full flex-col items-center justify-center border-2 border-dashed border-gray-300 hover:border-gray-400">
      <DatabaseNullIcon width={60} height={50} />
      <span className="mt-space-2 block text-sm font-medium text-gray-500">
        {message || 'No records found.'}
      </span>
    </div>
  );
}

export default RecordsNotFound;
