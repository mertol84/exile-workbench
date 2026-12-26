/** Adds the subfolder the site is served from, such as /repo on GitHub Pages. */
export const url = (path: string) => import.meta.env.BASE_URL.replace(/\/$/, '') + path;
