import { error, json } from '@sveltejs/kit';
import { searchVideos } from '../../../../tv-youtube';

export const GET = async ({ url }: { url: URL }) => {
  const query = url.searchParams.get('q')?.trim().slice(0, 120);
  if (!query) error(400, 'Type something to search for.');
  let videos;
  try {
    videos = await searchVideos(query);
  } catch {
    error(502, 'YouTube search is unavailable right now.');
  }
  return json(videos, { headers: { 'cache-control': 'public, max-age=600' } });
};
