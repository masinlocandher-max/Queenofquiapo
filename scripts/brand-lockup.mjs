// Render the supplied prismatic emblem at its original proportions. Knock out
// its near-white paper in the browser so the original brand art sits on maroon.
export function prismaticEmblem(placement) {
  const filter = `prismatic-paper-${placement}`;
  return `<svg class="prismatic-emblem prismatic-emblem--${placement}" viewBox="0 111 1536 773" width="120" height="60" aria-hidden="true" focusable="false"><defs><filter id="${filter}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  -7 -7 -7 0 20.65"/></filter></defs><image href="/assets/quiapo-prismatic-emblem.webp" width="1536" height="1024" filter="url(#${filter})"/></svg>`;
}
