import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import type { DefaultTheme, SiteConfig } from "vitepress";

const SITE = "https://radughitescu.github.io";

export const MOVED_PAGES = {
  "api/engines": "api/permissions",
  "api/types": "api/",
  "api/use-multiple-permissions": "api/use-permission",
  "api/use-permission-handler": "api/use-permission",
  "recipes/android-normalization": "guide/how-it-works",
  "recipes/imperative-camera-access": "api/functions",
  "recipes/onboarding-wall": "recipes/video-call",
  "recipes/recheck-on-foreground": "guide/how-it-works",
  "recipes/stale-permission-state": "guide/how-it-works",
  "recipes/testing-with-testing-engine": "guide/testing",
  "recipes/voice-note-composer": "recipes/speech-recognition",
};

function linksIn(items: DefaultTheme.SidebarItem[]): string[] {
  return items.flatMap(({ link, items: children = [] }) => [
    ...(link ? [link] : []),
    ...linksIn(children),
  ]);
}

export function writeExtraFiles({ outDir, srcDir, site }: SiteConfig<DefaultTheme.Config>): void {
  const { base, title, description, themeConfig } = site;
  const root = `${SITE}${base}`;
  const urlOf = (link: string) => root + link.replace(/^\//, "").replace(/(^|\/)README$/, "$1");

  const readPage = (link: string) => {
    const source = readFileSync(join(srcDir, `${link.replace(/\/$/, "/README")}.md`), "utf8");
    const folder = posix.dirname(`${link}x`);
    const text = source
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(
        /\]\((\.{1,2}\/[^)#\s]*?)(?:\.md)?(?=[)#])/g,
        (_, target) => `](${urlOf(posix.join(folder, target))}`,
      );
    return { title: /^# (.+)$/m.exec(text)?.[1] ?? link, url: urlOf(link), text };
  };

  const write = (name: string, content: string) => {
    const file = join(outDir, name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  };

  for (const [from, to] of Object.entries(MOVED_PAGES)) {
    const url = root + to;
    write(
      `${from}.html`,
      `<!doctype html><title>Moved</title><link rel="canonical" href="${url}"><meta http-equiv="refresh" content="0; url=${url}"><a href="${url}">${url}</a>\n`,
    );
  }

  const sidebar = Array.isArray(themeConfig.sidebar) ? themeConfig.sidebar : [];
  const pages = linksIn(sidebar).map(readPage);
  const intro = `# ${title}\n\n> ${description}\n`;
  const list = pages.map((page) => `- [${page.title}](${page.url})`).join("\n");
  write(
    "llms.txt",
    `${intro}\n## Pages\n\n${list}\n- [All pages in one file](${root}llms-full.txt)\n`,
  );
  write("llms-full.txt", `${intro}\n${pages.map((page) => page.text).join("\n\n---\n\n")}`);
}
