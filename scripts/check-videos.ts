/**
 * A page for looking at how the music videos start, nine at a time, and
 * marking those that show the answer in their first 5 seconds. Not part of
 * the site: run `npm run dev` and open /scripts/check-videos.html. See
 * "Checking how videos start" in docs/song-catalogue.md.
 *
 * What is marked is kept in this browser until the file is downloaded and
 * put in src/data/catalog/videoAnswers.json.
 */
import type { CatalogRow } from '../src/data/catalog';
import SONGS from '../src/data/catalog/songs.json';
import SAVED from '../src/data/catalog/videoAnswers.json';
import { withFoundVideos, type FoundVideos } from '../src/youtube/foundVideos';

/** The videos from the daily job, which aren't in songs.json on main. */
const FOUND = 'https://raw.githubusercontent.com/Dybecks/the-musicquiz/youtube-videos/found.json';
const PER_PAGE = 9;
const KEY = 'check-videos';

type Mark = 'opening' | 'clear' | 'unplayable';
const marks: Record<string, Mark> = JSON.parse(localStorage.getItem(KEY) ?? '{}');
const $ = (id: string) => document.getElementById(id)!;

let rows = SONGS as CatalogRow[];
try {
  rows = withFoundVideos(rows, (await (await fetch(FOUND)).json()) as FoundVideos);
} catch {
  alert('The videos found by the daily job could not be loaded: only those in songs.json are shown.');
}
const inFile = new Set([...SAVED.whole, ...SAVED.opening, ...SAVED.clear]);
const todo = rows.filter((r) => r.youtube && !r.youtubeShowsTitle && !inFile.has(r.youtube));
/** Where the page starts among `todo`: at the first video without a mark. */
let at = Math.max(0, todo.findIndex((r) => !marks[r.youtube!]));
if (todo.every((r) => marks[r.youtube!])) at = todo.length;
let picked: Record<string, Mark> = {};

function show(): void {
  const page = todo.slice(at, at + PER_PAGE);
  picked = Object.fromEntries(page.map((r) => [r.youtube!, marks[r.youtube!] ?? 'clear']));
  $('left').textContent = `${Math.max(0, todo.length - at)} of ${todo.length} left, ${Object.values(marks).filter((m) => m === 'opening').length} show the answer`;
  $('grid').replaceChildren(
    ...page.map((r) => {
      const id = r.youtube!;
      const box = document.createElement('div');
      const video = document.createElement('iframe');
      video.allow = 'autoplay';
      video.src = `https://www.youtube.com/embed/${id}?autoplay=1&mute=1&start=0&end=5&controls=0&playsinline=1`;
      const name = document.createElement('p');
      name.textContent = `${r.title} – ${r.artist} (${r.year})${r.from ? `, ${r.from}` : ''}`;
      const buttons = (['opening', 'unplayable'] as const).map((mark) => {
        const b = document.createElement('button');
        b.textContent = mark === 'opening' ? 'Shows the answer' : "Didn't play";
        return { mark, b };
      });
      const paint = () => buttons.forEach(({ mark, b }) => b.classList.toggle('on', picked[id] === mark));
      for (const { mark, b } of buttons) {
        b.onclick = () => {
          picked[id] = picked[id] === mark ? 'clear' : mark;
          paint();
        };
      }
      paint();
      box.append(video, name, ...buttons.map(({ b }) => b));
      return box;
    }),
  );
}

$('next').onclick = () => {
  Object.assign(marks, picked);
  localStorage.setItem(KEY, JSON.stringify(marks));
  at = Math.min(todo.length, at + PER_PAGE);
  show();
};
$('back').onclick = () => {
  at = Math.max(0, at - PER_PAGE);
  show();
};
$('again').onclick = () => {
  for (const f of document.querySelectorAll('iframe')) f.src = String(f.src);
};
$('download').onclick = () => {
  const marked = (mark: Mark) => Object.keys(marks).filter((id) => marks[id] === mark && !inFile.has(id));
  const lists = {
    whole: SAVED.whole,
    opening: [...SAVED.opening, ...marked('opening')].sort(),
    clear: [...SAVED.clear, ...marked('clear')].sort(),
  };
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(lists, null, 1) + '\n'], { type: 'application/json' }));
  link.download = 'videoAnswers.json';
  link.click();
};
show();
