/** For `fetch(...).catch(unreachable)`: the browser's own message ("Failed to fetch") is English in every language. */
export const unreachable = (): never => { throw new Error('网络连接失败，请检查网络或刷新页面后重试。'); };
