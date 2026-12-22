/**
 * Function for consisely creating a chunk of HTML nodes
 */
export function h<K extends keyof HTMLElementTagNameMap>(
  tagName: K,
  attrs?: Partial<HTMLElementTagNameMap[K]> & Record<string, unknown>,
  children?: readonly Node[] | null,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tagName);
  if (attrs) {
    Object.assign(el, attrs);
  }
  children?.forEach((child) => el.appendChild(child));
  return el;
}

export function requireElement<K extends keyof HTMLElementTagNameMap>(
  root: ParentNode,
  tag: K,
  selector: string = tag,
): HTMLElementTagNameMap[K] {
  const element = root.querySelector(selector);
  if (!element || element.localName !== tag) {
    throw new Error(`Expected <${tag}> at ${selector}`);
  }
  return element as HTMLElementTagNameMap[K];
}

export type ComponentEventListener<Events> = {
  <K extends keyof Events & string>(
    type: K,
    listener: (event: CustomEvent<Events[K]>) => void,
    options?: AddEventListenerOptions | boolean,
  ): void;
} & HTMLElement["addEventListener"];

/**
 * Useful little template literal tagging function to make template strings behave more like JSX
 * taken almost verbatim from https://blog.jim-nielsen.com/2019/jsx-like-syntax-for-tagged-template-literals/
 */
export function jsx(strings: readonly string[], ...values: unknown[]) {
  let out = "";
  strings.forEach((string, i) => {
    const value = values[i];

    if (Array.isArray(value)) {
      out += string + value.join("");
    } else if (typeof value === "string") {
      out += string + value;
    } else if (typeof value === "number") {
      out += string + String(value);
    } else {
      out += string;
    }
  });
  return out;
}

/**
 * Utility function to wrap an array of things in an HTML list
 */
export const listify = (
  arrayOfThings: readonly unknown[],
  isOrdered: boolean,
) => {
  return [
    isOrdered ? "<ol>" : "<ul>",
    ...arrayOfThings.map((i) => `<li>${i}</li>`),
    isOrdered ? "</ol>" : "</ul>",
  ].join("\n");
};

export const pluralize = (quantity: number, thing: string) => {
  return jsx`
		${quantity} ${thing}${quantity !== 1 && "s"}
	`;
};

export const CreateSvg = (
  body: string,
  width: string,
  height: string,
  classNames = "",
) => {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("width", width);
  svg.setAttribute("height", height);
  svg.setAttribute("viewBox", "0 0 24 24");
  classNames && svg.setAttribute("class", classNames);
  svg.innerHTML = body;
  return svg;
};

export const htmlToMarkdown = (html: Node) => {
  let out = "";
  html.childNodes.forEach((nd) => {
    if (nd instanceof Element) {
      switch (nd.tagName) {
        case "P":
          out += `\n${htmlToMarkdown(nd)}\n`;
          break;
        case "STRONG":
          out += `*${nd.textContent}*`;
          break;
        case "UL":
          out += `\n\n${htmlToMarkdown(nd)}\n`;
          break;
        case "LI":
          out += `* ${htmlToMarkdown(nd)}\n`;
          break;
      }
    } else if (nd.nodeType == Node.TEXT_NODE) {
      out += nd.textContent ?? "";
    }
  });

  return out;
};

export const queryParams = (
  paramsObject: Record<string, string | number | boolean>,
) => {
  return (
    "?" +
    Object.keys(paramsObject)
      .map(
        (k) =>
          `${encodeURIComponent(k)}=${encodeURIComponent(paramsObject[k])}`,
      )
      .join("&")
  );
};

/**
 * Centralized function to determine if the app is running in development mode
 */
export const isDevelopmentMode = () => {
  try {
    return (
      location.hostname === "localhost" ||
      location.hostname === "127.0.0.1" ||
      location.hostname.includes("local") ||
      location.search.includes("dev=true")
    );
  } catch (_error) {
    return false;
  }
};
