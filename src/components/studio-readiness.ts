/** Yield an actual display frame between the large, independent pieces of setup. */
export const nextPaint = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/**
 * Submission is not completion. Put a fence after the draw and check it without
 * blocking input or waiting synchronously on the GPU. This is a startup-only
 * handshake, never a second render loop.
 */
export async function presented(gl: WebGLRenderingContext | WebGL2RenderingContext, stopped: () => boolean) {
  if (!("fenceSync" in gl)) return nextPaint();
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  try {
    do {
      await nextPaint();
      if (!fence || stopped() || gl.isContextLost()) return;
    } while (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED);
  } finally {
    if (fence) gl.deleteSync(fence);
  }
}
