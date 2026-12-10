export type TvVideo = { id: string; title: string; channel: string; meta?: string; published?: string };

/** Channels whose latest uploads fill the TV home screen. Harlos Music plays the default piano video. */
export const TV_CHANNELS = ['UCb1cAfRDC_-JlbiTfzNd3Wg'];

const VIDEO_ID = /^[\w-]{11}$/;
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'" };
const decode = (text: string) => text.replace(/&(amp|lt|gt|quot|apos|#39);/g, (_, name: string) => ENTITIES[name]);
const tag = (xml: string, name: string) => decode(new RegExp(`<${name}>([^<]*)</${name}>`).exec(xml)?.[1] ?? '');

/** Reads the Atom feed at youtube.com/feeds/videos.xml?channel_id=… */
export function parseFeed(xml: string): TvVideo[] {
  return xml.split('<entry>').slice(1).flatMap((entry) => {
    const id = tag(entry, 'yt:videoId');
    if (!VIDEO_ID.test(id)) return [];
    const published = tag(entry, 'published');
    return [{ id, title: tag(entry, 'title'), channel: tag(entry, 'name'), published, meta: published.slice(0, 10) }];
  });
}

type Runs = { simpleText?: string; runs?: { text: string }[] } | undefined;
const words = (value: Runs) => value?.simpleText ?? value?.runs?.map((run) => run.text).join('') ?? '';

/** Collects every videoRenderer in an InnerTube search response, wherever YouTube nests it. */
export function parseSearch(data: unknown): TvVideo[] {
  const found: TvVideo[] = [];
  const seen = new Set<string>();
  const visit = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { node.forEach(visit); return; }
    for (const [key, value] of Object.entries(node)) {
      if (key === 'videoRenderer' && value && typeof value === 'object') {
        const video = value as { videoId?: string; title?: Runs; ownerText?: Runs; lengthText?: Runs; viewCountText?: Runs; publishedTimeText?: Runs };
        if (video.videoId && VIDEO_ID.test(video.videoId) && !seen.has(video.videoId)) {
          seen.add(video.videoId);
          const meta = [words(video.viewCountText), words(video.publishedTimeText), words(video.lengthText)].filter(Boolean).join(' · ');
          found.push({ id: video.videoId, title: words(video.title), channel: words(video.ownerText), meta });
        }
      } else visit(value);
    }
  };
  visit(data);
  return found;
}

// ponytail: InnerTube is YouTube's unofficial web API, used without a key. If YouTube changes it, search fails
// and the TV keeps its feed. The upgrade path is the YouTube Data API with a key held by the Worker.
export async function searchVideos(query: string): Promise<TvVideo[]> {
  const response = await fetch('https://www.youtube.com/youtubei/v1/search?prettyPrint=false', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: '2.20241201.00.00', hl: 'en', gl: 'US' } }, query }),
  });
  if (!response.ok) throw new Error(`YouTube search returned ${response.status}`);
  return parseSearch(await response.json()).slice(0, 24);
}

export async function channelVideos(channels = TV_CHANNELS): Promise<TvVideo[]> {
  const feeds = await Promise.allSettled(channels.map(async (channel) => {
    const response = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${channel}`);
    if (!response.ok) throw new Error(`YouTube feed returned ${response.status}`);
    return parseFeed(await response.text());
  }));
  return feeds.flatMap((feed) => feed.status === 'fulfilled' ? feed.value : [])
    .sort((a, b) => (b.published ?? '').localeCompare(a.published ?? ''));
}
