type SessionStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function createSiteSessionStorage(tab: SessionStore, device: SessionStore) {
  let rememberForLogin: boolean | undefined;
  return {
    chooseForLogin(remember: boolean) {
      rememberForLogin = remember;
    },
    finishLogin() {
      rememberForLogin = undefined;
    },
    getItem(key: string) {
      return tab.getItem(key) ?? device.getItem(key);
    },
    setItem(key: string, value: string) {
      const remember = rememberForLogin ??
        (tab.getItem(key) === null && device.getItem(key) !== null);
      const [destination, other] = remember ? [device, tab] : [tab, device];
      destination.setItem(key, value);
      other.removeItem(key);
    },
    removeItem(key: string) {
      tab.removeItem(key);
      device.removeItem(key);
    },
  };
}
