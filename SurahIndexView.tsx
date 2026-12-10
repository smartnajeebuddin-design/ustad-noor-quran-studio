import React, { useMemo, useState } from "react";
import { BookOpen, Search, Sparkles } from "lucide-react";
import { SURAH_DIRECTORY } from "../data/studioCatalog";
import type { AyahRef, SurahSummary } from "../types/studio";

interface SurahIndexViewProps {
  onOpenAyahInStudio: (ref: AyahRef, askTeacher: boolean) => void;
}

export const SurahIndexView: React.FC<SurahIndexViewProps> = ({
  onOpenAyahInStudio,
}) => {
  const [query, setQuery] = useState("");
  const [selectedSurah, setSelectedSurah] = useState<SurahSummary>(
    SURAH_DIRECTORY[1] // Al-Baqarah default
  );
  const [ayahInput, setAyahInput] = useState("153");

  const filteredSurahs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return SURAH_DIRECTORY;
    return SURAH_DIRECTORY.filter(
      (s) =>
        s.nameEnglish.toLowerCase().includes(q) ||
        s.meaning.toLowerCase().includes(q) ||
        String(s.number) === q
    );
  }, [query]);

  const handleSelectSurah = (surah: SurahSummary) => {
    setSelectedSurah(surah);
    setAyahInput("1");
  };

  const parsedAyah = Math.min(
    selectedSurah.ayahCount,
    Math.max(1, Number.parseInt(ayahInput, 10) || 1)
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
      {/* Left: Searchable 114 Surah List */}
      <div className="lg:col-span-7 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-semibold text-[#141D1B]">
              Quran Surah Index
            </h1>
            <p className="text-sm text-[#5A6764]">
              Browse all 114 Surahs and launch any Ayah directly onto the Broadcast Stage.
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-[#5A6764] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search surah name or number..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-[#141D1B]/12 text-sm text-[#141D1B] placeholder:text-[#7D8885] focus:outline-none focus:border-[#0F3D34]"
            />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#141D1B]/10 overflow-hidden">
          <div className="max-h-[560px] overflow-y-auto studio-scroll divide-y divide-[#141D1B]/8">
            {filteredSurahs.map((surah) => {
              const isSelected = selectedSurah.number === surah.number;
              return (
                <button
                  key={surah.number}
                  type="button"
                  onClick={() => handleSelectSurah(surah)}
                  className={`w-full px-5 py-3.5 flex items-center justify-between gap-4 text-left transition-colors cursor-pointer ${
                    isSelected ? "bg-[#0F3D34] text-white" : "hover:bg-[#FAF8F4]"
                  }`}
                >
                  <div className="flex items-center gap-4 min-w-0">
                    <span
                      className={`font-mono-tabular text-xs w-8 shrink-0 ${
                        isSelected ? "text-[#E7C678]" : "text-[#5A6764]"
                      }`}
                    >
                      {String(surah.number).padStart(3, "0")}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">
                        {surah.nameEnglish}
                      </p>
                      <p
                        className={`text-xs truncate ${
                          isSelected ? "text-[#D6D1C4]" : "text-[#5A6764]"
                        }`}
                      >
                        {surah.meaning} ·{" "}
                        <span className="font-mono-tabular">
                          {surah.ayahCount}
                        </span>{" "}
                        ayahs
                      </p>
                    </div>
                  </div>
                  <span
                    className={`font-arabic text-xl shrink-0 ${
                      isSelected ? "text-[#E7C678]" : "text-[#141D1B]"
                    }`}
                    dir="rtl"
                  >
                    {surah.nameArabic}
                  </span>
                </button>
              );
            })}
            {filteredSurahs.length === 0 && (
              <div className="p-8 text-center text-sm text-[#5A6764]">
                No Surahs match "{query}".
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Right: Verse Selector & Launch Panel */}
      <div className="lg:col-span-5">
        <div className="bg-white rounded-2xl border border-[#141D1B]/10 p-6 flex flex-col gap-6 sticky top-6">
          <div className="flex items-start justify-between gap-4 pb-5 border-b border-[#141D1B]/10">
            <div>
              <p className="text-xs font-medium text-[#8C6825]">
                Surah <span className="font-mono-tabular">{selectedSurah.number}</span> of 114
              </p>
              <h2 className="font-display text-2xl font-semibold text-[#141D1B] mt-1">
                {selectedSurah.nameEnglish}
              </h2>
              <p className="text-sm text-[#5A6764]">
                {selectedSurah.meaning} ·{" "}
                <span className="font-mono-tabular">{selectedSurah.ayahCount}</span>{" "}
                verses
              </p>
            </div>
            <span className="font-arabic text-3xl text-[#0F3D34]" dir="rtl">
              {selectedSurah.nameArabic}
            </span>
          </div>

          <div className="flex flex-col gap-2">
            <label
              htmlFor="ayah-number-input"
              className="text-xs font-medium text-[#4A5754]"
            >
              Select Ayah Number (1 to {selectedSurah.ayahCount})
            </label>
            <div className="flex items-center gap-3">
              <input
                id="ayah-number-input"
                type="number"
                min={1}
                max={selectedSurah.ayahCount}
                value={ayahInput}
                onChange={(e) => setAyahInput(e.target.value)}
                className="w-32 px-3.5 py-2.5 rounded-xl bg-[#FAF8F4] border border-[#141D1B]/15 font-mono-tabular text-sm text-[#141D1B] focus:outline-none focus:border-[#0F3D34]"
              />
              <span className="text-xs text-[#5A6764] font-mono-tabular">
                Ref {selectedSurah.number}:{parsedAyah}
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-3 pt-2">
            <button
              type="button"
              onClick={() =>
                onOpenAyahInStudio(
                  { surah: selectedSurah.number, ayah: parsedAyah },
                  true
                )
              }
              className="w-full px-4 py-3 rounded-xl bg-[#0F3D34] text-white text-sm font-medium hover:bg-[#0B2E27] transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>Teach {selectedSurah.nameEnglish} {selectedSurah.number}:{parsedAyah} with Ustad Noor</span>
            </button>

            <button
              type="button"
              onClick={() =>
                onOpenAyahInStudio(
                  { surah: selectedSurah.number, ayah: parsedAyah },
                  false
                )
              }
              className="w-full px-4 py-3 rounded-xl bg-[#FAF8F4] border border-[#141D1B]/15 text-[#141D1B] text-sm font-medium hover:bg-[#EFECE4] transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <BookOpen className="w-4 h-4" />
              <span>Display Ayah Only on Stage</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
