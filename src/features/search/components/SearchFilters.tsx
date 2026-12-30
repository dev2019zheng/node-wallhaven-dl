import { RotateCcw } from "lucide-react";
import type { UseFormRegister } from "react-hook-form";
import type { SearchPageFormValues } from "../search-page-session";

import { searchOptions } from "@/infrastructure/repositories";

const sortLabels = {
  date_added: "Date added", toplist: "Toplist", relevance: "Relevance",
  views: "Views", favorites: "Favorites", random: "Random",
};

type Props = {
  register: UseFormRegister<SearchPageFormValues>;
  toplist: boolean;
  onToplist: () => void;
  onReset: () => void;
  open: boolean;
};

export function SearchFilters({ register, toplist, onToplist, onReset, open }: Props) {
  return (
    <section aria-label="Search filters" className="wh-filters" id="search-filters" hidden={!open}>
      <label>
        Category
        <select className="wh-control" form="wallpaper-search" {...register("category")}>
          <option value="all">All</option>
          <option value="general">General</option>
          <option value="anime">Anime</option>
          <option value="people">People</option>
          <option value="ga">General + Anime</option>
          <option value="gp">General + People</option>
        </select>
      </label>
      <label>
        Purity
        <select className="wh-control" form="wallpaper-search" {...register("purityPreset")}>
          <option value="sfw">SFW</option>
          <option value="sketchy">Sketchy</option>
          <option value="nsfw">NSFW</option>
          <option value="ws">SFW + Sketchy</option>
          <option value="wn">SFW + NSFW</option>
          <option value="sn">Sketchy + NSFW</option>
          <option value="all">All</option>
        </select>
      </label>
      <label>
        Sorting
        <select className="wh-control" form="wallpaper-search" {...register("sorting")}>
          {searchOptions.sorts.map(sort => <option key={sort} value={sort}>{sortLabels[sort]}</option>)}
        </select>
      </label>
      {toplist && (
        <label>
          Toplist range
          <select className="wh-control" form="wallpaper-search" {...register("topRange")}>
            <option value="1M">Past month</option>
            <option value="1d">Past day</option>
            <option value="3d">Past 3 days</option>
            <option value="1w">Past week</option>
            <option value="3M">Past 3 months</option>
            <option value="6M">Past 6 months</option>
            <option value="1y">Past year</option>
          </select>
        </label>
      )}
      <label>
        Resolution
        <select className="wh-control" form="wallpaper-search" {...register("resolution")}>
          <option value="all">All</option>
          <option value="1920x1080">1080p+</option>
          <option value="2560x1440">2K+</option>
          <option value="3840x2160">4K+</option>
        </select>
      </label>
      <label>
        Aspect ratio
        <select className="wh-control" form="wallpaper-search" {...register("aspectRatio")}>
          <option value="all">All</option>
          <option value="16x9">16:9</option>
          <option value="16x10">16:10</option>
          <option value="21x9">21:9</option>
          <option value="4x3">4:3</option>
          <option value="portrait">Portrait</option>
        </select>
      </label>
      {searchOptions.colors.length > 0 && (
        <label>
          Color
          <select className="wh-control" form="wallpaper-search" {...register("colors")}>
            <option value="">All</option>
            {searchOptions.colors.map(color => (
              <option key={color} value={color} style={{ backgroundColor: "#" + color, color: parseInt(color, 16) > 0xaaaaaa ? "#000" : "#fff" }}>
                #{color}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="wh-number">
        Start page
        <input
          className="wh-control"
          type="number"
          min={1}
          form="wallpaper-search"
          {...register("page", { valueAsNumber: true })}
        />
      </label>
      <label className="wh-number">
        Batch pages
        <input
          className="wh-control"
          type="number"
          min={1}
          form="wallpaper-search"
          {...register("pagesToDownload", { valueAsNumber: true })}
        />
      </label>
      {!toplist && (
        <button className="wh-chip" type="button" onClick={onToplist}>
          Use Toplist
        </button>
      )}
      <button
        aria-label="Reset filters"
        title="Reset filters"
        className="wh-icon-button"
        type="button"
        onClick={onReset}
      >
        <RotateCcw />
      </button>
    </section>
  );
}
