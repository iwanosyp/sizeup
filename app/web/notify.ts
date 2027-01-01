// Browser stub for modules/sizeup-notify: local Android notifications do not run in the browser build.
export const requestNotifyPermission = async () => false;
export const showDirectionsNotice = (_title: string, _body: string) => {};
export const clearDirectionsNotice = () => {};
export const showWindChangeNotice = (_title: string, _body: string) => {};
export const scheduleWindChangeNotice = (_delayMs: number, _title: string, _body: string) => {};
export const clearWindChangeNotice = () => {};
