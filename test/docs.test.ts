import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, posix } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", async () => (await import("./harness")).reactNative);

import { MOVED_PAGES } from "../docs/.vitepress/extra-files.mjs";
import { EXPO_SOURCES } from "../src/system/expo";
import { nativePlan } from "../src/system/native-plan";
import { compile } from "./compile";

const APP = `
import type { ReactElement, ReactNode } from "react";

type Component<Props = object> = (props: Props) => ReactElement;
type Matchers = Record<"toBe" | "toEqual", (value: unknown) => void> & {
  toBeOnTheScreen: () => void;
};

declare global {
  const Altitude: Component;
  const AltitudeIsUnknown: Component;
  const AreaMap: Component;
  const Call: Component<{ sendsVideo: boolean; sendsSound: boolean }>;
  const Card: Component<{ title: string; text: string; children: ReactNode }>;
  const ConnectLater: Component;
  const ContactList: Component;
  const CourierMap: Component;
  const DeviceList: Component;
  const EnterCodeByHand: Component;
  const EnterEmailAddress: Component;
  const HeartRate: Component;
  const PhotoGrid: Component;
  const PhotosAreOff: Component;
  const PrimaryButton: Component<{ title: string; onPress: () => void }>;
  const QRScanner: Component;
  const RootNavigator: Component;
  const RouteMap: Component<{ showsUser?: boolean }>;
  const Scanner: Component;
  const SecondaryButton: Component<{ title: string; onPress: () => void }>;

  const analytics: { track: (name: string, details: object) => void };
  const HealthModule: {
    isAuthorized: () => Promise<boolean>;
    authorize: () => Promise<boolean>;
  };
  function initializeAds(options?: { personalized: boolean }): void;
  function readContacts(): Promise<string[]>;
  function t(key: string, values?: Record<string, string>): string;

  const jest: {
    replaceProperty: (object: object, name: string, value: unknown) => void;
    restoreAllMocks: () => void;
  };
  function afterEach(run: () => void): void;
  function test(name: string, run: () => Promise<void>): void;
  function expect(value: unknown): Matchers;
}
`;

const PACKAGES = `
declare module "expo-camera" {
  export function useCameraPermissions(): [
    { granted: boolean; canAskAgain: boolean } | null,
    () => Promise<unknown>,
    () => Promise<unknown>,
  ];
}
declare module "expo-media-library" {
  export function addListener(listener: () => void): { remove: () => void };
}
declare module "expo-sensors" {
  export const Barometer: {
    getPermissionsAsync: () => Promise<{ status: string; canAskAgain: boolean }>;
    requestPermissionsAsync: () => Promise<{ status: string; canAskAgain: boolean }>;
  };
}
declare module "expo-speech-recognition" {
  export const ExpoSpeechRecognitionModule: { start: (options: { lang: string }) => void };
}
declare module "@testing-library/react-native" {
  export function render(element: import("react").ReactNode): Promise<void>;
  export function fireEvent(element: object, event: string, value: unknown): Promise<void>;
  export const screen: {
    findByText: (text: string) => Promise<object>;
    getByRole: (role: string) => object;
  };
  export const userEvent: { press: (element: object) => Promise<void> };
}
declare module "*/scanner-screen" {
  export const ScannerScreen: () => import("react").ReactElement;
}
`;

function pagesIn(folder: string): string[] {
  return readdirSync(join("docs", folder))
    .filter((name) => name.endsWith(".md"))
    .map((name) => `docs/${folder}/${name}`);
}

const pages = [
  "README.md",
  "docs/before-after.md",
  ...["api", "guide", "guides", "recipes"].flatMap(pagesIn),
];
const read = (page: string) => readFileSync(page, "utf8");

const samples = new Map<string, string>();
for (const page of pages) {
  const blocks = [...read(page).matchAll(/^[ ]*```(tsx|ts)\n([\s\S]*?)^[ ]*```/gm)];
  blocks.forEach(([, , code = ""], index) => {
    samples.set(`${page.replace(/[./]/g, "-")}-${index + 1}.tsx`, `${code}\nexport {};\n`);
  });
}

describe("the samples in the docs", () => {
  const problems = compile(new Map([...samples, ["app.d.ts", APP], ["packages.d.ts", PACKAGES]]));

  it("are found", () => {
    expect(samples.size).toBeGreaterThan(35);
    expect(problems.get("app.d.ts")).toEqual([]);
    expect(problems.get("packages.d.ts")).toEqual([]);
  });

  it.each([...samples.keys()])("compile: %s", (name) => {
    expect(problems.get(name)).toEqual([]);
  });
});

function sectionOf(page: string, heading: string): string {
  const [, section = ""] = read(page).split(`\n${heading}\n`);
  return section.split(/\n#{2,4} /)[0] ?? "";
}

function rowsOf(section: string): string[][] {
  return section
    .split("\n")
    .filter((line) => line.startsWith("| `"))
    .map((line) => line.split("|").slice(1, -1));
}

const codesIn = (text = "") => [...text.matchAll(/`([^`]+)`/g)].map(([, code = ""]) => code);

describe("the table of names", () => {
  const rows = rowsOf(sectionOf("docs/api/permissions.md", "## Names"));
  const packages = new Map(rows.map(([name, , expo]) => [codesIn(name)[0] ?? "", codesIn(expo)]));

  it("lists the Expo packages that the library looks for, in their order", () => {
    for (const [name, sources] of EXPO_SOURCES) {
      expect(packages.get(name), name).toEqual(sources.map(({ from }) => from));
    }
    expect(packages.size).toBe(EXPO_SOURCES.size + 1);
    expect(packages.get("bluetooth")).toEqual(["react-native-permissions"]);
  });

  it("lists the Android permissions that the library asks for", () => {
    const entries = rowsOf(
      sectionOf("docs/api/permissions.md", "## Android permissions behind the names"),
    );
    const listed = new Map(
      entries.flatMap(([names, list]) => codesIn(names).map((name) => [name, codesIn(list)])),
    );
    for (const name of packages.keys()) {
      const asked = new Set<string>();
      for (let api = 24; api <= 36; api += 1) {
        const plan = nativePlan(name, "android", api);
        if (plan && typeof plan !== "string") for (const each of plan.ask) asked.add(each);
      }
      const expected = [...asked].map((each) => each.replace("android.permission.", ""));
      const manual: Record<string, string[]> = {
        backgroundLocation: ["location", "ACCESS_BACKGROUND_LOCATION"],
        notifications: ["POST_NOTIFICATIONS"],
        speechRecognition: ["RECORD_AUDIO"],
      };
      expect(listed.get(name)?.sort(), name).toEqual((manual[name] ?? expected).sort());
    }
  });

  it("lists a usage text for each name that needs one", () => {
    const rowsWithKeys = rowsOf(sectionOf("docs/guides/ios-privacy-manifest.md", "## Usage texts"));
    const names = rowsWithKeys.flatMap(([cell]) => codesIn(cell));
    expect([...names, "notifications"].sort()).toEqual([...packages.keys()].sort());
  });
});

function anchorsOf(page: string): string[] {
  const headings = read(page).matchAll(/^#{1,4} (.+)$/gm);
  return [...headings].map(([, heading = ""]) =>
    heading
      .toLowerCase()
      .replace(/[^\w\s-]/g, "")
      .trim()
      .replace(/\s/g, "-"),
  );
}

describe("the links", () => {
  it("lead from each message of the library to a section of the troubleshooting page", () => {
    const [, union = ""] = readFileSync("src/system/warn-once.ts", "utf8").split("Problem =");
    const ids = [...(union.split(";")[0] ?? "").matchAll(/"([\w-]+)"/g)].map(([, id]) => id);
    expect(ids.length).toBeGreaterThan(9);
    expect(anchorsOf("docs/guide/troubleshooting.md")).toEqual(expect.arrayContaining(ids));
  });

  it.each(pages)("of %s lead to sections that exist", (page) => {
    for (const [, link = ""] of read(page).matchAll(/\]\((?!https?:)([^)\s]+)\)/g)) {
      const [path = "", anchor] = link.split("#");
      const target = path ? posix.join(posix.dirname(page), path) : page;
      const file = target.endsWith("/") ? `${target}README.md` : target;
      expect(existsSync(file), `${page}: ${link}`).toBe(true);
      if (anchor) expect(anchorsOf(file), `${page}: ${link}`).toContain(anchor);
    }
  });
});

describe("the pictures of the README", () => {
  const folder =
    "https://raw.githubusercontent.com/radughitescu/react-native-permission-handler/main/";
  const urls = [...read("README.md").matchAll(/!\[[^\]]+\]\((\S+\.png)\)/g)].map(
    ([, url = ""]) => url,
  );

  it("are in the repository", () => {
    expect(urls.length).toBeGreaterThan(0);
    for (const url of urls) expect(existsSync(url.replace(folder, "")), url).toBe(true);
  });
});

describe("a page that has moved", () => {
  const exists = (link: string) => existsSync(`docs/${link.replace(/\/$/, "/README")}.md`);

  it.each(Object.entries(MOVED_PAGES))("%s leads to %s", (from, to) => {
    expect(exists(from)).toBe(false);
    expect(exists(to)).toBe(true);
  });
});
