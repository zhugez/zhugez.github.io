import { json } from '@sveltejs/kit';
import { channelVideos } from '../../../../tv-youtube';

export const GET = async () => json(await channelVideos(), { headers: { 'cache-control': 'public, max-age=1800' } });
