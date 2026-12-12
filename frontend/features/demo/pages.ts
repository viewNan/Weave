// Pages that need push notifications or live AI generation. The demo build hides links to them,
// and the demo Worker sends visitors who open them directly back to the console.
export const demoHiddenPages = ['/morning-brief', '/console/morning-brief', '/console/notifications', '/console/settings', '/settings', '/push', '/console/connect'];

export const hiddenInDemo = (href: string) => {
  const path = href.split(/[?#]/)[0];
  return demoHiddenPages.some(page => path === page || path.startsWith(`${page}/`));
};
