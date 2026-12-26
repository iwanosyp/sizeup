export const spoken: string[] = [];
export const voices: { identifier: string; language: string }[] = [];
export const speak = (t: string) => { spoken.push(t); };
export const stop = () => {};
export const getAvailableVoicesAsync = async () => voices;
