// 小红书的 buildVersion 末三位是构建序号（例如 9460001 → 9460）。
export async function clientVersion(xhs) {
  function parse(options) {
    const value = options && options.miniToolEnv && options.miniToolEnv.buildVersion;
    if (!/^[1-9]\d{6,}$/.test(String(value)) || !Number.isSafeInteger(Number(value))) return 0;
    return Math.floor(Number(value) / 1000);
  }
  const version = parse(xhs && xhs.launchOptions);
  const tool = xhs && xhs.miniTool;
  if (version || !tool || typeof tool.getLaunchOptions !== 'function') return version;
  try { return parse(await tool.getLaunchOptions()); } catch (_) { return 0; }
}

const browserKeys = { profile: 'avengers-demo-profile', sound: 'avengers-sound' };

export async function openStorage(xhs) {
  const version = await clientVersion(xhs);
  if (!xhs || (version > 0 && version < 9460)) {
    return {
      native: false,
      read: key => window.localStorage.getItem(browserKeys[key]),
      write: (key, data) => window.localStorage.setItem(browserKeys[key], data)
    };
  }
  const tool = xhs.miniTool;
  if (!version || !tool || typeof tool.getStorage !== 'function' || typeof tool.setStorage !== 'function') {
    throw new Error('容器存储不可用');
  }
  return {
    native: true,
    async read(key) {
      // Android 与 iOS 的缺项返回不同。能枚举时先判空；读取被拒绝时不回退。
      if (typeof tool.getStorageInfo === 'function') {
        const info = await tool.getStorageInfo();
        if (!info || !Array.isArray(info.keys)) throw new Error('无法确认容器存储内容');
        if (!info.keys.includes(key)) return null;
      }
      const result = await tool.getStorage({ key });
      if (!result || result.data === undefined) throw new Error('存储未返回数据');
      return result.data === '' ? null : result.data;
    },
    write: (key, data) => tool.setStorage({ key, data })
  };
}

// 新值优先；旧版静音值只在容器证实尚无记录时读取。所有写入按发起顺序完成。
export function soundPreference(storage) {
  let touched = false;
  let writes = Promise.resolve();
  function write(value) {
    const next = writes.then(async () => (await storage).write('sound', value));
    writes = next.catch(() => {});
    return next;
  }
  return {
    async restore() {
      const store = await storage;
      const current = await store.read('sound');
      if (!store.native || current !== null) return current !== '0';
      if (touched) return false;
      const legacy = window.localStorage.getItem(browserKeys.sound);
      const value = legacy === '0' ? '0' : '1';
      await write(value);
      if (!touched && await store.read('sound') !== value) throw new Error('静音设置尚未确认');
      return value === '1';
    },
    save(enabled) {
      touched = true;
      return write(enabled ? '1' : '0');
    },
    wasChanged: () => touched
  };
}
