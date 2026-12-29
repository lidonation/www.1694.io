import React from 'react';

const SearchBar = ({
  searchText,
  setSearchText,
  handleFilter,
  handleSort,
}: {
  searchText: string;
  setSearchText: any;
  handleFilter?: Function;
  handleSort?: Function;
}) => {
  return (
    <div className="gap-space-6 flex flex-row">
      <div className="rounded-pill relative flex flex-row items-center justify-start border border-blue-800">
        <div className="pl-space-5 pointer-events-none absolute flex items-center justify-center">
          <img src="/svgs/search.svg" alt="Search Icon" />
        </div>
        <input
          type="text"
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          data-testid="drep-search-input"
          className="py-space-3 pl-space-8 rounded-pill h-full w-full bg-transparent placeholder:font-black focus:border-none"
          placeholder="Search..."
        />
      </div>
      <div className="gap-space-2 flex max-w-5 flex-row items-center justify-center">
        <div
          className="w-full shrink-0 cursor-pointer"
          onClick={() => handleFilter()}
        >
          <img src="/svgs/filter.svg" alt="Filter Icon" />
        </div>
        <div
          className="w-full shrink-0 cursor-pointer"
          onClick={() => handleSort()}
        >
          <img src="/svgs/arrows-sort.svg" alt="Arrows Sort" />
        </div>
      </div>
    </div>
  );
};

export default SearchBar;
