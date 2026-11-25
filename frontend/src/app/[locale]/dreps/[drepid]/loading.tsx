import React from 'react';

const Loading = () => {
  return (
    <div className="flex h-screen w-full items-center justify-center">
      <h1 className="sr-only">Loading</h1>
      <div className="loader" aria-hidden="true"></div>
    </div>
  );
};

export default Loading;
