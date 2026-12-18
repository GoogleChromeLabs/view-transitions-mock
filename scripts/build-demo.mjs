/**
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const demoDir = path.join(rootDir, "demo");
const outDir = path.join(rootDir, "dist-demo");

const GA_MEASUREMENT_ID = "G-754F24EHD8";

const SKIP_FILES = new Set([
  ".DS_Store",
  "view-transitions-mock.js",
  "view-transitions-mock.js.map",
]);

const COOKIE_CONSENT_SNIPPET = `
    <div id="cookie-consent" role="region" aria-label="Cookie consent" hidden></div>
    <style>
      #cookie-consent {
        display: flex;
        align-items: center;
        justify-content: center;
        flex-wrap: wrap;
        gap: 1rem;
        position: fixed;
        bottom: 0;
        inset-inline: 0;
        padding: 1rem;
        background: var(--bg-color);
        color: var(--text-color);
        border-top: 1px solid var(--card-border);
        z-index: 100;
        transition:
          transform 0.3s ease-out,
          display 0.3s ease-out allow-discrete;
      }

      @starting-style {
        #cookie-consent {
          transform: translateY(100%);
        }
      }

      #cookie-consent[hidden] {
        display: none;
        transform: translateY(100%);
      }

      #cookie-consent a {
        color: var(--accent-color);
      }

      #cookie-consent button {
        white-space: nowrap;
        padding: 0.5rem 1rem;
        color: #fff;
        border: 0;
        background-color: #1a73e8;
        border-radius: 1rem;
        cursor: pointer;
      }
    </style>
    <script>
      (() => {
        const storageKey = "cdd-cookie-consent";
        const element = document.getElementById("cookie-consent");
        if (!element) return;

        try {
          if (localStorage.getItem(storageKey)) return;
        } catch {}

        const p = document.createElement("p");
        p.append(
          "Chrome.dev uses cookies from Google to deliver and enhance the quality of its services and to analyze traffic. ",
        );
        const link = document.createElement("a");
        link.href = "https://policies.google.com/technologies/cookies";
        link.textContent = "Learn more.";
        p.appendChild(link);

        const button = document.createElement("button");
        button.type = "button";
        button.textContent = "Ok, Got it.";
        button.addEventListener("click", () => {
          element.setAttribute("hidden", "");
          try {
            localStorage.setItem(storageKey, "1");
          } catch {}
        });

        const wrapper = document.createElement("p");
        wrapper.appendChild(button);
        element.replaceChildren(p, wrapper);
        element.removeAttribute("hidden");
      })();
    </script>`;

const GA_SNIPPET = `
    <script async src="https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}"></script>
    <script>
      window.dataLayer = window.dataLayer || [];
      function gtag() {
        dataLayer.push(arguments);
      }
      gtag("js", new Date());
      gtag("config", "${GA_MEASUREMENT_ID}");
    </script>`;

const DEPLOY_INJECTION = `${COOKIE_CONSENT_SNIPPET}\n${GA_SNIPPET}\n`;

function copyDemoFiles(srcDir, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (SKIP_FILES.has(entry.name)) continue;
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyDemoFiles(srcPath, destPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function findIndexHtmlFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...findIndexHtmlFiles(fullPath));
    } else if (entry.isFile() && entry.name === "index.html") {
      results.push(fullPath);
    }
  }
  return results;
}

fs.rmSync(outDir, { recursive: true, force: true });
copyDemoFiles(demoDir, outDir);

await esbuild.build({
  entryPoints: [path.join(rootDir, "src", "index.ts")],
  sourcemap: true,
  bundle: true,
  outfile: path.join(outDir, "view-transitions-mock.js"),
  platform: "browser",
  format: "esm",
});

const indexFiles = findIndexHtmlFiles(outDir);
for (const filePath of indexFiles) {
  const html = fs.readFileSync(filePath, "utf8");
  const bodyCloseIndex = html.lastIndexOf("</body>");
  if (bodyCloseIndex === -1) {
    throw new Error(`Missing </body> tag in ${filePath}`);
  }
  const updated =
    html.slice(0, bodyCloseIndex) +
    DEPLOY_INJECTION +
    html.slice(bodyCloseIndex);
  fs.writeFileSync(filePath, updated, "utf8");
  console.log(
    `Injected GA + Cookie Consent into ${path.relative(rootDir, filePath)}`,
  );
}

console.log(`Built deployable demo in ${path.relative(rootDir, outDir)}/`);
