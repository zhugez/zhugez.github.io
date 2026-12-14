<script lang="ts">
  import Profile from '../components/Profile.svelte';
  import '../styles/global.css';

  const canonical = 'https://lyngocvu.tech/';
  const title = 'Ly Ngoc Vu (ZhugeZ) · Studio 808';
  const description = 'The portfolio of Ly Ngoc Vu. Explore the print archive, visit the interactive Studio 808 listening room, or play Zhuge World.';
  const image = `${canonical}media/studio-808-share.jpg`;
  const imageAlt = 'Studio 808 by ZhugeZ: a 3D room with a wine-red sofa, cobalt workstation, vinyl records and a harbor sunset.';
</script>

<svelte:head>
  <title>{title}</title>
  <link rel="canonical" href={canonical} />
  <meta name="description" content={description} />

  <meta property="og:type" content="website" />
  <meta property="og:url" content={canonical} />
  <meta property="og:site_name" content="ZhugeZ" />
  <meta property="og:title" content={title} />
  <meta property="og:description" content={description} />
  <meta property="og:image" content={image} />
  <meta property="og:image:type" content="image/jpeg" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content={imageAlt} />

  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content={title} />
  <meta name="twitter:description" content={description} />
  <meta name="twitter:image" content={image} />
  <meta name="twitter:image:alt" content={imageAlt} />
</svelte:head>

<Profile />
