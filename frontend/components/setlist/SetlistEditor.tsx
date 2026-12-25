"use client";

import Link from "next/link";
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent, type UniqueIdentifier } from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { ArrowDown, ArrowUp, GripVertical, ListMusic, LoaderCircle, Play, Plus, Save, Search, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { getLibrarySong, listLibrarySongs, type LibraryCursor, type LibrarySongSummary } from "@/lib/song-library";
import { getSetlist, saveSetlist, type Setlist, type SetlistConflict } from "@/lib/setlists";
import Button from "@/components/ui/Button";

const NEW_SETLIST = "new";

function isConflict(error: unknown): error is SetlistConflict {
  return error instanceof Error && error.name === "SetlistConflict";
}

function SortableSong({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined, transition }}
      className={`relative rounded-lg border bg-background/50 p-3 motion-reduce:!transition-none ${isDragging ? "z-10 border-primary bg-card shadow-lg" : "border-border"}`}
    >
      <div className="flex items-start gap-2 sm:gap-3">
        {/* touch-none only on the handle, so the rest of the row still scrolls the page. */}
        <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners} aria-roledescription="mục sắp xếp được" aria-label={`Kéo để đổi vị trí ${title}`} className="inline-flex size-9 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground hover:text-foreground active:cursor-grabbing"><GripVertical aria-hidden="true" className="size-4" /></button>
        {children}
      </div>
    </li>
  );
}

export default function SetlistEditor({ uid, id }: { uid: string; id: string }) {
  const router = useRouter();
  const isNew = id === NEW_SETLIST;
  const [setlist, setSetlist] = useState<Setlist | null | undefined>(undefined);
  const [name, setName] = useState("");
  const [songIds, setSongIds] = useState<string[]>([]);
  const [songDetails, setSongDetails] = useState<Record<string, LibrarySongSummary | null>>({});
  const [librarySongs, setLibrarySongs] = useState<LibrarySongSummary[]>([]);
  const [libraryCursor, setLibraryCursor] = useState<LibraryCursor | undefined>();
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [library, existing] = await Promise.all([
          listLibrarySongs(uid),
          isNew ? Promise.resolve<Setlist | null>(null) : getSetlist(uid, id),
        ]);
        if (!active) return;
        const initialDetails: Record<string, LibrarySongSummary | null> = Object.fromEntries(
          library.songs.map((song) => [song.id, song]),
        );
        if (existing) {
          const loaded = await Promise.all(existing.songIds.map((songId) => getLibrarySong(uid, songId)));
          existing.songIds.forEach((songId, index) => {
            const song = loaded[index];
            initialDetails[songId] = song
              ? { id: song.id, title: song.title, fromKey: song.fromKey, toKey: song.toKey, fromMode: song.fromMode, updatedAt: new Date() }
              : null;
          });
        }
        if (!active) return;
        setLibrarySongs(library.songs);
        setLibraryCursor(library.nextCursor);
        setSetlist(existing);
        setName(existing?.name ?? "");
        setSongIds(existing?.songIds ?? []);
        setSongDetails(initialDetails);
      } catch {
        if (active) setError("Không thể mở setlist. Vui lòng thử lại.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [uid, id, isNew]);

  async function loadMoreSongs() {
    if (!libraryCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const result = await listLibrarySongs(uid, libraryCursor);
      setLibrarySongs((current) => {
        const ids = new Set(current.map((song) => song.id));
        return [...current, ...result.songs.filter((song) => !ids.has(song.id))];
      });
      setSongDetails((current) => ({
        ...current,
        ...Object.fromEntries(result.songs.map((song) => [song.id, song])),
      }));
      setLibraryCursor(result.nextCursor);
    } catch {
      setError("Không thể tải thêm bài hát. Vui lòng thử lại.");
    } finally {
      setLoadingMore(false);
    }
  }

  const filteredLibrarySongs = useMemo(() => {
    const keyword = search.trim().toLocaleLowerCase();
    return librarySongs.filter((song) => !keyword || song.title.toLocaleLowerCase().includes(keyword));
  }, [librarySongs, search]);

  function addSong(song: LibrarySongSummary) {
    if (songIds.includes(song.id)) return;
    if (songIds.length >= 30) {
      setError("Setlist chỉ được có tối đa 30 bài hát.");
      return;
    }
    setError(null);
    setSongDetails((current) => ({ ...current, [song.id]: song }));
    setSongIds((current) => [...current, song.id]);
  }

  function removeSong(index: number) {
    setSongIds((current) => current.filter((_, currentIndex) => currentIndex !== index));
  }

  function moveSong(index: number, offset: -1 | 1) {
    const destination = index + offset;
    if (destination < 0 || destination >= songIds.length) return;
    setSongIds((current) => {
      const next = [...current];
      [next[index], next[destination]] = [next[destination], next[index]];
      return next;
    });
  }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const songTitle = (songId: UniqueIdentifier) => songDetails[String(songId)]?.title ?? "bài hát";
  const position = (songId: UniqueIdentifier) => songIds.indexOf(String(songId)) + 1;

  function handleDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    setSongIds((current) => arrayMove(current, current.indexOf(String(active.id)), current.indexOf(String(over.id))));
  }

  async function save() {
    setSaving(true);
    setError(null);
    setSavedMessage(null);
    try {
      const target = setlist ? { id: setlist.id, revision: setlist.revision } : undefined;
      const saved = await saveSetlist(uid, name, songIds, target);
      setSavedMessage("Đã lưu setlist.");
      if (!setlist) {
        router.replace(`/setlists/${saved.id}`);
      } else {
        setSetlist((current) => current ? { ...current, name: saved.name, songIds: saved.songIds, revision: saved.revision, updatedAt: new Date() } : current);
      }
    } catch (saveError) {
      setError(isConflict(saveError) ? saveError.message : saveError instanceof Error ? saveError.message : "Không thể lưu setlist.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <p role="status" className="inline-flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> Đang mở setlist…</p>;
  }
  if (error && setlist === undefined) {
    return <div className="space-y-3"><p role="alert" className="text-sm text-danger">{error}</p><Button href="/setlists" variant="outline">Quay lại</Button></div>;
  }
  if (!isNew && setlist === null) {
    return <div className="space-y-3"><p role="alert" className="text-sm text-muted-foreground">Không tìm thấy setlist này.</p><Button href="/setlists" variant="outline">Quay lại</Button></div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/setlists" className="inline-flex min-h-11 items-center rounded-md text-sm font-semibold text-primary hover:underline">← Tất cả setlist</Link>
        {!isNew && setlist && (
          <Link href={`/setlists/${setlist.id}/play`} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90">
            <Play aria-hidden="true" className="size-4 fill-current" /> Biểu diễn
          </Link>
        )}
      </div>
      <div>
        <h1 className="font-display text-3xl font-bold tracking-tight">{isNew ? "Tạo setlist" : "Chỉnh sửa setlist"}</h1>
        <p className="mt-2 text-sm text-muted-foreground">Sắp xếp bài hát theo đúng thứ tự cho buổi diễn của bạn.</p>
      </div>
      <section className="rounded-xl border border-border bg-card p-4 shadow-sm sm:p-6">
        <label htmlFor="setlist-name" className="text-sm font-semibold">Tên setlist</label>
        <input id="setlist-name" value={name} maxLength={120} onChange={(event) => setName(event.target.value)} placeholder="Ví dụ: Show Acoustic tối thứ bảy" className="mt-2 h-12 w-full rounded-xl border border-border bg-background/70 px-4 text-foreground placeholder:text-muted-foreground/50 dark:placeholder:text-muted-foreground/70 focus:border-primary/50 focus:outline-none focus:ring-2 focus:ring-primary" />
        <p className="mt-1 text-xs text-muted-foreground">{name.length}/120 ký tự</p>
      </section>
      {error && <p role="alert" className="rounded-lg border border-danger/30 bg-danger/5 p-3 text-sm text-danger">{error}</p>}
      {savedMessage && <p role="status" className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm text-primary">{savedMessage}</p>}
      <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
        <section className="rounded-xl border border-border bg-card p-4 shadow-sm sm:p-6" aria-labelledby="selected-songs-heading">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 id="selected-songs-heading" className="font-display text-xl font-bold">Bài trong setlist</h2>
              <p className="mt-1 text-xs text-muted-foreground">{songIds.length}/30 bài · kéo thả hoặc dùng nút lên/xuống để sắp xếp</p>
            </div>
            <ListMusic aria-hidden="true" className="size-5 text-primary" />
          </div>
          {songIds.length === 0 ? (
            <p className="mt-6 rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Setlist đang trống. Chọn bài từ thư viện ở bên cạnh.</p>
          ) : (
            <DndContext
              id="setlist-songs"
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
              accessibility={{
                screenReaderInstructions: { draggable: "Nhấn phím cách hoặc Enter để nhấc bài hát, dùng phím mũi tên để di chuyển, nhấn lại để thả, Escape để huỷ." },
                announcements: {
                  onDragStart: ({ active }) => `Đã nhấc ${songTitle(active.id)}, vị trí ${position(active.id)}.`,
                  onDragOver: ({ active, over }) => over ? `${songTitle(active.id)} đang ở vị trí ${position(over.id)}.` : undefined,
                  onDragEnd: ({ active, over }) => over ? `Đã thả ${songTitle(active.id)} vào vị trí ${position(over.id)}.` : `Đã thả ${songTitle(active.id)}.`,
                  onDragCancel: ({ active }) => `Đã huỷ di chuyển ${songTitle(active.id)}.`,
                },
              }}
            >
            <SortableContext items={songIds} strategy={verticalListSortingStrategy}>
            <ol className="mt-4 space-y-2">
              {songIds.map((songId, index) => {
                const song = songDetails[songId];
                return (
                  <SortableSong key={songId} id={songId} title={song?.title ?? "bài hát"}>
                      <span aria-hidden="true" className="mt-1 flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">{index + 1}</span>
                      <div className="min-w-0 flex-1">
                        {song ? <p className="truncate font-semibold">{song.title}</p> : <p className="font-semibold text-danger">Bài hát không còn khả dụng</p>}
                        {!song && <p className="mt-1 text-xs text-muted-foreground">Bài đã bị xóa khỏi thư viện nhưng vẫn giữ vị trí trong setlist.</p>}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button type="button" onClick={() => moveSong(index, -1)} disabled={index === 0} aria-label={`Đưa ${song?.title ?? "bài hát"} lên trước`} className="inline-flex size-9 items-center justify-center rounded-md border border-border text-muted-foreground hover:text-foreground disabled:opacity-40"><ArrowUp aria-hidden="true" className="size-4" /></button>
                        <button type="button" onClick={() => moveSong(index, 1)} disabled={index === songIds.length - 1} aria-label={`Đưa ${song?.title ?? "bài hát"} xuống sau`} className="inline-flex size-9 items-center justify-center rounded-md border border-border text-muted-foreground hover:text-foreground disabled:opacity-40"><ArrowDown aria-hidden="true" className="size-4" /></button>
                        <button type="button" onClick={() => removeSong(index)} aria-label={`Bỏ ${song?.title ?? "bài hát"} khỏi setlist`} className="inline-flex size-9 items-center justify-center rounded-md border border-border text-muted-foreground hover:border-danger hover:text-danger"><Trash2 aria-hidden="true" className="size-4" /></button>
                      </div>
                  </SortableSong>
                );
              })}
            </ol>
            </SortableContext>
            </DndContext>
          )}
        </section>
        <section className="rounded-xl border border-border bg-card p-4 shadow-sm sm:p-6" aria-labelledby="library-songs-heading">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 id="library-songs-heading" className="font-display text-xl font-bold">Chọn từ thư viện</h2>
              <p className="mt-1 text-xs text-muted-foreground">Chỉ hiển thị các bài bạn đã lưu.</p>
            </div>
            <Search aria-hidden="true" className="size-5 text-primary" />
          </div>
          <div className="relative mt-4">
            <label htmlFor="song-search" className="sr-only">Tìm bài hát</label>
            <input id="song-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm theo tên bài…" className="h-11 w-full rounded-lg border border-border bg-background/70 pl-10 pr-3 text-sm focus:border-primary/50 focus:outline-none focus:ring-2 focus:ring-primary" />
            <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground" />
          </div>
          <div className="mt-3 max-h-[26rem] space-y-2 overflow-y-auto pr-1">
            {filteredLibrarySongs.length === 0 ? <p className="rounded-lg border border-dashed border-border p-5 text-center text-sm text-muted-foreground">Không tìm thấy bài phù hợp.</p> : filteredLibrarySongs.map((song) => {
              const selected = songIds.includes(song.id);
              return <div key={song.id} className="flex items-center gap-3 rounded-lg border border-border p-3"><p className="min-w-0 flex-1 truncate text-sm font-medium">{song.title}</p><button type="button" onClick={() => addSong(song)} disabled={selected || songIds.length >= 30} className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-md border border-border px-3 text-xs font-semibold hover:border-primary hover:text-primary disabled:opacity-50">{selected ? "Đã thêm" : <><Plus aria-hidden="true" className="size-3.5" /> Thêm</>}</button></div>;
            })}
          </div>
          {libraryCursor && <button type="button" onClick={() => void loadMoreSongs()} disabled={loadingMore} className="mt-3 flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-border px-3 text-sm font-semibold hover:bg-muted disabled:opacity-50">{loadingMore && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}{loadingMore ? "Đang tải…" : "Tải thêm bài"}</button>}
        </section>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border pt-5">
        <Link href="/setlists" className="inline-flex min-h-11 items-center rounded-lg border border-border px-4 text-sm font-semibold hover:bg-muted">Hủy</Link>
        <Button type="button" onClick={() => void save()} disabled={saving || !name.trim()} isLoading={saving} leftIcon={<Save aria-hidden="true" className="size-4" />}>Lưu setlist</Button>
      </div>
    </div>
  );
}
