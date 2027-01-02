import assert from "node:assert/strict";

export async function assertAutomatedAccessibility(page, label) {
  const result = await page.evaluate(() => {
    const browserWindow = globalThis.window;
    const browserDocument = globalThis.document;
    const visible = (element) => {
      const style = browserWindow.getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return style.display !== "none" && style.visibility !== "hidden" && rect.width > 0 && rect.height > 0;
    };
    const accessibleName = (element) => {
      const ariaLabel = element.getAttribute("aria-label")?.trim();
      if (ariaLabel) return ariaLabel;
      const labelledBy = element.getAttribute("aria-labelledby");
      if (labelledBy) {
        const text = labelledBy.split(/\s+/).map((id) => browserDocument.getElementById(id)?.textContent ?? "").join(" ").trim();
        if (text) return text;
      }
      if (element.labels?.length) {
        const text = Array.from(element.labels).map((label) => label.textContent ?? "").join(" ").trim();
        if (text) return text;
      }
      const text = (element.innerText || element.textContent || "").trim();
      if (text) return text;
      return element.getAttribute("title")?.trim() ?? "";
    };
    const unnamed = [];
    for (const element of browserDocument.querySelectorAll("a[href],button,input,select,textarea")) {
      if (!visible(element) || element.disabled || element.type === "hidden") continue;
      if (!accessibleName(element)) unnamed.push(`${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ""}.${element.className || "no-class"}`);
    }
    const imagesWithoutAlt = Array.from(browserDocument.querySelectorAll("img:not([alt])")).map((image) => image.getAttribute("src") ?? "unknown");
    const positiveTabIndexes = Array.from(browserDocument.querySelectorAll("[tabindex]"))
      .filter((element) => Number(element.getAttribute("tabindex")) > 0)
      .map((element) => element.getAttribute("tabindex"));
    const onboarding = browserDocument.querySelector(".onboarding-checklist");
    const mainLandmarks = Array.from(browserDocument.querySelectorAll("main"));
    const landmarkFailures = onboarding && (mainLandmarks.length !== 1 || !mainLandmarks[0].contains(onboarding))
      ? [`Expected one main landmark containing onboarding; found ${mainLandmarks.length}`]
      : [];
    const parseColor = (value) => {
      const match = value.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s]+([\d.]+))?\s*\)/);
      if (!match) return null;
      return [Number(match[1]), Number(match[2]), Number(match[3]), match[4] === undefined ? 1 : Number(match[4])];
    };
    const composite = (foreground, background) => {
      const alpha = foreground[3] + background[3] * (1 - foreground[3]);
      if (alpha === 0) return [255, 255, 255, 1];
      return [
        (foreground[0] * foreground[3] + background[0] * background[3] * (1 - foreground[3])) / alpha,
        (foreground[1] * foreground[3] + background[1] * background[3] * (1 - foreground[3])) / alpha,
        (foreground[2] * foreground[3] + background[2] * background[3] * (1 - foreground[3])) / alpha,
        alpha,
      ];
    };
    const backgroundFor = (element) => {
      const layers = [];
      let current = element;
      while (current) {
        const color = parseColor(browserWindow.getComputedStyle(current).backgroundColor);
        if (color && color[3] > 0) {
          layers.push(color);
          if (color[3] >= 1) break;
        }
        current = current.parentElement;
      }
      let background = [255, 255, 255, 1];
      for (let index = layers.length - 1; index >= 0; index -= 1) background = composite(layers[index], background);
      return background;
    };
    const luminance = (color) => {
      const channels = color.slice(0, 3).map((channel) => {
        const value = channel / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      });
      return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
    };
    const contrast = (foreground, background) => {
      const first = luminance(foreground);
      const second = luminance(background);
      return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
    };
    const contrastRoots = Array.from(browserDocument.querySelectorAll(".student-page,.teacher-page,.onboarding-checklist,.personal-settings,.organization-report,.admin-storage-page,.notification-center,.portal-skip-link,.side-nav"));
    const contrastElements = new Set();
    for (const root of contrastRoots) {
      contrastElements.add(root);
      for (const element of root.querySelectorAll("*")) contrastElements.add(element);
    }
    const contrastFailures = [];
    for (const element of contrastElements) {
      if (!visible(element)) continue;
      const text = Array.from(element.childNodes).filter((node) => node.nodeType === 3).map((node) => node.textContent ?? "").join(" ").trim();
      if (!text) continue;
      const style = browserWindow.getComputedStyle(element);
      const foreground = parseColor(style.color);
      if (!foreground) continue;
      const background = backgroundFor(element);
      const actualForeground = composite(foreground, background);
      const fontSize = Number.parseFloat(style.fontSize) || 16;
      const bold = Number.parseInt(style.fontWeight, 10) >= 700;
      const threshold = fontSize >= 24 || (bold && fontSize >= 18.66) ? 3 : 4.5;
      const ratio = contrast(actualForeground, background);
      if (ratio + 0.01 < threshold) {
        contrastFailures.push({
          element: `${element.tagName.toLowerCase()}.${element.className || "no-class"}`,
          text: text.slice(0, 80),
          ratio: Math.round(ratio * 100) / 100,
          threshold,
          color: style.color,
          background: `rgb(${background.slice(0, 3).map((channel) => Math.round(channel)).join(",")})`,
        });
      }
    }
    const readabilityFailures = [];
    const touchFailures = [];
    const readabilityRoots = Array.from(browserDocument.querySelectorAll(".student-page,.teacher-page"));
    for (const root of readabilityRoots) {
      const textElements = new Set();
      for (const element of root.querySelectorAll("*")) {
        const text = Array.from(element.childNodes)
          .filter((node) => node.nodeType === 3)
          .map((node) => node.textContent ?? "")
          .join(" ")
          .trim();
        if (text && visible(element)) textElements.add(element);
      }
      for (const element of textElements) {
        const fontSize = Number.parseFloat(browserWindow.getComputedStyle(element).fontSize) || 0;
        const requiredSize = element.matches(".task-desc,.task-title,.student-next-action p") ? 18 : 16;
        if (fontSize + 0.01 < requiredSize) {
          readabilityFailures.push({ element: `${element.tagName.toLowerCase()}.${element.className || "no-class"}`, fontSize, requiredSize, text: element.textContent?.trim().slice(0, 60) });
        }
      }
      const touchElements = new Set();
      for (const element of root.querySelectorAll("button,a[href],input,select,textarea")) {
        if (!visible(element) || element.disabled || element.type === "hidden") continue;
        if (element.type === "checkbox" || element.type === "radio") {
          const label = element.closest("label") ?? element.labels?.[0];
          touchElements.add(label && visible(label) ? label : element);
        } else {
          touchElements.add(element);
        }
      }
      for (const element of touchElements) {
        const rect = element.getBoundingClientRect();
        if (rect.width + 0.01 < 44 || rect.height + 0.01 < 44) {
          touchFailures.push({ element: `${element.tagName.toLowerCase()}.${element.className || "no-class"}`, width: Math.round(rect.width), height: Math.round(rect.height) });
        }
      }
    }
    return { unnamed, imagesWithoutAlt, positiveTabIndexes, landmarkFailures, contrastFailures, readabilityFailures, touchFailures };
  });
  assert.deepEqual(result.unnamed, [], `${label} has controls without accessible names: ${JSON.stringify(result.unnamed)}`);
  assert.deepEqual(result.imagesWithoutAlt, [], `${label} has images without alt attributes: ${JSON.stringify(result.imagesWithoutAlt)}`);
  assert.deepEqual(result.positiveTabIndexes, [], `${label} has positive tabindex values: ${JSON.stringify(result.positiveTabIndexes)}`);
  assert.deepEqual(result.landmarkFailures, [], `${label} has invalid main landmarks: ${JSON.stringify(result.landmarkFailures)}`);
  assert.deepEqual(result.contrastFailures, [], `${label} has contrast failures: ${JSON.stringify(result.contrastFailures)}`);
  assert.deepEqual(result.readabilityFailures, [], `${label} has readability failures: ${JSON.stringify(result.readabilityFailures)}`);
  assert.deepEqual(result.touchFailures, [], `${label} has touch-target failures: ${JSON.stringify(result.touchFailures)}`);
  globalThis.console.log(`PASS ${label} passes automated accessible-name, image-alt, tabindex, contrast, readability and touch-target checks`);
}
