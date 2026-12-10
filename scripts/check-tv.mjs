import assert from 'node:assert/strict';
import { parseFeed, parseSearch } from '../src/tv-youtube.ts';

const feed = parseFeed(`<feed><title>Channel</title><entry><yt:videoId>_xACLTRM5fo</yt:videoId><title>Star Wish &amp; more</title>
<author><name>Harlos Music</name></author><published>2026-12-10T07:08:43+00:00</published></entry>
<entry><yt:videoId>bad id</yt:videoId><title>x</title></entry></feed>`);
assert.deepEqual(feed, [{ id: '_xACLTRM5fo', title: 'Star Wish & more', channel: 'Harlos Music', published: '2026-12-10T07:08:43+00:00', meta: '2026-12-10' }]);

const video = (videoId, extra = {}) => ({ videoRenderer: { videoId, title: { runs: [{ text: 'mumei' }, { text: ' piano' }] }, ownerText: { runs: [{ text: 'Harlos' }] }, ...extra } });
const results = parseSearch({ contents: { sections: [{ items: [video('eCkMQraVsUA', { viewCountText: { simpleText: '1M views' }, lengthText: { simpleText: '4:01' } }), { shelf: [video('eCkMQraVsUA'), video('javascript:')] }, video('dQw4w9WgXcQ')] }] } });
assert.deepEqual(results.map((v) => v.id), ['eCkMQraVsUA', 'dQw4w9WgXcQ'], 'Search keeps valid, unique video ids wherever YouTube nests them');
assert.equal(results[0].title, 'mumei piano');
assert.equal(results[0].meta, '1M views · 4:01');
assert.deepEqual(parseSearch(null), []);
console.log('PASS check-tv: channel feed, search results, invalid and duplicate ids');
