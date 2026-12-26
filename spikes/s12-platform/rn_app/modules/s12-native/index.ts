import { requireNativeModule } from "expo-modules-core";

type Launch = { action: string | null; data: string | null; text: string | null };
type S12 = {
  openValhalla(tarPath: string): Promise<number>;
  route(json: string): Promise<string>;
  matrix(json: string): Promise<string>;
  sha256(path: string): Promise<string>;
  launch(): Launch;
  memoryMb(): number;
  device(): string;
  addListener(name: "newIntent", fn: (l: Launch) => void): { remove(): void };
};

export default requireNativeModule<S12>("S12Native");
export type { Launch };
