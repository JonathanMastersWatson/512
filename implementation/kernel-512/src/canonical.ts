export type CanonicalJsonValue =
  | null
  | boolean
  | number
  | string
  | CanonicalJsonValue[]
  | { [key: string]: CanonicalJsonValue };

function normalizeCanonicalValue(value: unknown): CanonicalJsonValue {
  if (
    value === null ||
    typeof value === "boolean" ||
    typeof value === "string"
  ) {
    return value;
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new TypeError("Canonical JSON does not allow non-finite numbers.");
    }
    return value;
  }

  if (Array.isArray(value)) {
    return value.map(normalizeCanonicalValue);
  }

  if (typeof value === "object") {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      throw new TypeError("Canonical JSON only accepts plain objects.");
    }

    const normalized: Record<string, CanonicalJsonValue> = {};
    for (const key of Object.keys(value).sort()) {
      const child = (value as Record<string, unknown>)[key];
      if (child === undefined) {
        throw new TypeError(
          `Canonical JSON does not allow undefined at ${key}.`,
        );
      }
      normalized[key] = normalizeCanonicalValue(child);
    }
    return normalized;
  }

  throw new TypeError(`Canonical JSON cannot serialize ${typeof value}.`);
}

export function canonicalJson(value: unknown): string {
  return JSON.stringify(normalizeCanonicalValue(value));
}

export async function sha256Hex(value: string | Uint8Array): Promise<string> {
  const source =
    typeof value === "string" ? new TextEncoder().encode(value) : value;
  const buffer = new ArrayBuffer(source.byteLength);
  new Uint8Array(buffer).set(source);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

export async function hashCanonical(value: unknown): Promise<string> {
  return sha256Hex(canonicalJson(value));
}

export function functionSourceForIntegrity(
  fn: Function,
  normalizeEsbuildIndexBinding = false,
): string {
  const source = Function.prototype.toString.call(fn);
  const esbuildBindingAliases: Record<string, string> = {
    nonEmptyString2: "nonEmptyString",
    isSha2562: "isSha256",
  };
  const controlKeywords = new Set(["if", "for", "while", "switch", "catch"]);
  const blockKeywords = new Set(["else", "try", "finally", "do"]);
  const regexPrefixes = new Set([
    "(",
    "[",
    "{",
    ",",
    ";",
    ":",
    "=",
    "!",
    "?",
    "+",
    "-",
    "*",
    "%",
    "&",
    "|",
    "^",
    "~",
    "<",
    ">",
    "&&",
    "||",
    "??",
    "=>",
    "return",
    "throw",
    "case",
    "delete",
    "void",
    "typeof",
    "instanceof",
    "in",
    "of",
    "yield",
    "await",
    "new",
  ]);
  const controlParens: boolean[] = [];
  const controlBraces: boolean[] = [];
  let output = "";
  let index = 0;
  let previousToken = "";
  let pendingControlParen = false;
  let expectsControlBlock = false;

  const copyQuoted = (quote: string) => {
    output += quote;
    index += 1;
    while (index < source.length) {
      const character = source[index];
      output += character;
      index += 1;
      if (character === "\\") {
        if (index < source.length) {
          output += source[index];
          index += 1;
        }
      } else if (character === quote) {
        break;
      }
    }
  };

  const copyRegexLiteral = () => {
    output += "/";
    index += 1;
    let inCharacterClass = false;
    let escaped = false;
    while (index < source.length) {
      const character = source[index];
      output += character;
      index += 1;
      if (escaped) {
        escaped = false;
      } else if (character === "\\") {
        escaped = true;
      } else if (character === "[" && !inCharacterClass) {
        inCharacterClass = true;
      } else if (character === "]" && inCharacterClass) {
        inCharacterClass = false;
      } else if (character === "/" && !inCharacterClass) {
        break;
      } else if (character === "\n") {
        break;
      }
    }
    while (index < source.length && /[A-Za-z]/.test(source[index])) {
      output += source[index];
      index += 1;
    }
  };

  while (index < source.length) {
    const character = source[index];

    if (/\s/.test(character)) {
      output += character;
      index += 1;
      continue;
    }

    if (character === "'" || character === '"' || character === "`") {
      copyQuoted(character);
      previousToken = "value";
      expectsControlBlock = false;
      continue;
    }

    if (source.startsWith("//", index)) {
      while (
        index < source.length &&
        source[index] !== "\n" &&
        source[index] !== "\r"
      ) {
        output += source[index];
        index += 1;
      }
      continue;
    }

    if (source.startsWith("/*", index)) {
      output += "/*";
      index += 2;
      while (index < source.length && !source.startsWith("*/", index)) {
        output += source[index];
        index += 1;
      }
      if (index < source.length) {
        output += "*/";
        index += 2;
      }
      continue;
    }

    if (
      character === "/" &&
      source[index + 1] !== "/" &&
      source[index + 1] !== "*" &&
      regexPrefixes.has(previousToken)
    ) {
      copyRegexLiteral();
      previousToken = "value";
      expectsControlBlock = false;
      continue;
    }

    const wrappedImport = source
      .slice(index)
      .match(/^\(0,\s*__vite_ssr_import_\d+__\.([A-Za-z_$][\w$]*)\)/);
    if (wrappedImport) {
      output += wrappedImport[1];
      index += wrappedImport[0].length;
      previousToken = wrappedImport[1];
      expectsControlBlock = false;
      continue;
    }

    const importedMember = source
      .slice(index)
      .match(/^__vite_ssr_import_\d+__\.([A-Za-z_$][\w$]*)/);
    if (importedMember) {
      output += importedMember[1];
      index += importedMember[0].length;
      previousToken = importedMember[1];
      expectsControlBlock = false;
      continue;
    }

    const identifier = source
      .slice(index)
      .match(/^[A-Za-z_$][A-Za-z0-9_$]*/)?.[0];
    if (identifier) {
      const isProperty = previousToken === "." || previousToken === "?.";
      let nextIndex = index + identifier.length;
      while (/\s/.test(source[nextIndex] ?? "")) nextIndex += 1;
      const isKnownBindingReference =
        !isProperty &&
        (source[nextIndex] === "(" || source[nextIndex] === ")") &&
        Object.hasOwn(esbuildBindingAliases, identifier);
      // These are the exact local names esbuild assigns in the API entry graph.
      output +=
        normalizeEsbuildIndexBinding && identifier === "index2"
          ? "index"
          : isKnownBindingReference
            ? esbuildBindingAliases[identifier]
            : identifier;
      index += identifier.length;
      if (!isProperty && controlKeywords.has(identifier)) {
        pendingControlParen = true;
        expectsControlBlock = identifier === "catch";
      } else if (!isProperty && blockKeywords.has(identifier)) {
        pendingControlParen = false;
        expectsControlBlock = true;
      } else if (expectsControlBlock) {
        expectsControlBlock = false;
      }
      previousToken = identifier;
      continue;
    }

    if (character === "(") {
      controlParens.push(pendingControlParen);
      pendingControlParen = false;
      expectsControlBlock = false;
      output += character;
      index += 1;
      previousToken = character;
      continue;
    }

    if (character === ")") {
      expectsControlBlock = controlParens.pop() ?? false;
      output += character;
      index += 1;
      previousToken = character;
      continue;
    }

    if (character === "{") {
      controlBraces.push(expectsControlBlock);
      expectsControlBlock = false;
      output += character;
      index += 1;
      previousToken = character;
      continue;
    }

    if (character === "}") {
      const closesControlBlock = controlBraces.pop() ?? false;
      output += character;
      index += 1;
      if (closesControlBlock && source[index] === ";") {
        index += 1;
      }
      previousToken = closesControlBlock ? "control-block-close" : "}";
      continue;
    }

    const punctuator = source
      .slice(index)
      .match(
        /^(?:=>|===|!==|==|!=|<=|>=|&&|\|\||\?\?|[?.=!,;:+\-*%&|^~<>/])/,
      )?.[0];
    const token = punctuator ?? character;
    output += token;
    index += token.length;
    if (expectsControlBlock) {
      expectsControlBlock = false;
    }
    previousToken = token;
  }

  return output;
}
