import React from "react";
import { BookOpen, Download, Trash2 } from "lucide-react";
import type { AyahRef, SavedNote } from "../types/studio";
import { containsUrduOrArabicScript } from "../utils/tagParser";

interface SavedNotesViewProps {
  notes: SavedNote[];
  onOpenAyah: (ref: AyahRef) => void;
  onDeleteNote: (id: string) => void;
}

export const SavedNotesView: React.FC<SavedNotesViewProps> = ({
  notes,
  onOpenAyah,
  onDeleteNote,
}) => {
  const handleExportMarkdown = () => {
    if (notes.length === 0) return;
    const md = notes
      .map((n) => {
        const refLine = n.ayahRef ? `Ayah: ${n.ayahRef.surah}:${n.ayahRef.ayah}\n` : "";
        return `## ${n.title}\n${refLine}Saved: ${new Date(n.createdAt).toLocaleString()}\n\n${n.content}\n\n---\n`;
      })
      .join("\n");

    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "ustad-noor-tafseer-notes.md";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[#141D1B]">
            Saved Tafseer Notes &amp; Bookmarks
          </h1>
          <p className="text-sm text-[#5A6764]">
            Personal study notes and bookmarked verses stored locally in your browser.
          </p>
        </div>

        {notes.length > 0 && (
          <button
            type="button"
            onClick={handleExportMarkdown}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-[#141D1B]/15 text-xs font-medium text-[#141D1B] hover:bg-[#FAF8F4] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Notes (.md)</span>
          </button>
        )}
      </div>

      {notes.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#141D1B]/10 p-12 text-center flex flex-col items-center gap-3">
          <BookOpen className="w-7 h-7 text-[#8C6825]" />
          <h2 className="font-display text-lg font-semibold text-[#141D1B]">
            No Saved Notes Yet
          </h2>
          <p className="text-sm text-[#5A6764] max-w-md">
            Bookmark any Ayah from the Broadcast Stage or click "Save Note" on any
            explanation from Ustad Noor to build your personal tafseer notebook.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {notes.map((note) => {
            const isRtl = containsUrduOrArabicScript(note.content);
            return (
              <article
                key={note.id}
                className="bg-white rounded-2xl border border-[#141D1B]/10 p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-base font-semibold text-[#141D1B]">
                        {note.title}
                      </h3>
                      <p className="text-xs text-[#5A6764] mt-0.5">
                        {new Date(note.createdAt).toLocaleDateString(undefined, {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                        })}
                        {note.ayahRef && (
                          <>
                            <span className="mx-1.5" aria-hidden="true">·</span>
                            <span className="font-mono-tabular">
                              Ayah {note.ayahRef.surah}:{note.ayahRef.ayah}
                            </span>
                          </>
                        )}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteNote(note.id)}
                      aria-label="Delete saved note"
                      className="p-2 rounded-lg text-[#5A6764] hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <p
                    dir={isRtl ? "rtl" : "ltr"}
                    className={`text-sm text-[#24302D] whitespace-pre-wrap line-clamp-6 ${
                      isRtl ? "font-urdu text-right" : "leading-relaxed"
                    }`}
                  >
                    {note.content}
                  </p>
                </div>

                {note.ayahRef && (
                  <div className="pt-3 border-t border-[#141D1B]/8">
                    <button
                      type="button"
                      onClick={() => onOpenAyah(note.ayahRef!)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0F3D34] hover:underline cursor-pointer"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>
                        Open Ayah {note.ayahRef.surah}:{note.ayahRef.ayah} on Stage
                      </span>
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
