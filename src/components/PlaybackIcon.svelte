<script lang="ts">
  import { DECK_ICONS } from './room-feature';
  let { name }: { name: keyof typeof DECK_ICONS } = $props();
</script>

<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
  <path d={DECK_ICONS[name]} />
</svg>
