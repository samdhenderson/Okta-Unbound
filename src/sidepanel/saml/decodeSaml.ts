/**
 * @module sidepanel/saml/decodeSaml
 * @description Turn a base64 `SAMLResponse` into the handful of facts a sign-on
 * problem is actually about.
 *
 * Nothing in the extension parsed XML before this, so the stance is stated once
 * here and followed everywhere below — it is the same stance `shared/ruleEvaluator`
 * takes toward Okta expressions:
 *
 * - **A real parser, never a regular expression and never `eval`.** `DOMParser`
 *   reads the document; no part of the assertion is ever executed, interpolated
 *   into markup, or handed to `innerHTML`.
 * - **Every value is untrusted.** An assertion is written by an identity provider
 *   and carries end-user-controlled strings. It is rendered through React's
 *   escaping as text, and it is never used to decide anything.
 * - **Bounded input.** A pasted value over {@link MAX_INPUT_LENGTH} is refused
 *   rather than parsed; a decoded document over {@link MAX_DOCUMENT_LENGTH} is too.
 * - **No entity resolution and no network.** `DOMParser` in a browser resolves no
 *   external entities, which is what makes this safe against the classic XXE
 *   shape. Nothing here fetches.
 *
 * **A decoded assertion is a bearer credential inside its validity window, and
 * PII throughout.** It is never persisted, never logged, and never sent anywhere.
 * The caller holds it while the reader is looking at it and drops it.
 *
 * What this module will not do is diagnose. It reports what the assertion
 * *contains*. "This is why the login failed" needs the app's own configuration to
 * compare against, and this has only one side of that (`docs/claims.md`).
 */

/** Longest base64 input accepted. Real assertions are a few kilobytes. */
export const MAX_INPUT_LENGTH = 1_000_000;

/** Longest decoded document accepted. */
export const MAX_DOCUMENT_LENGTH = 2_000_000;

/** Why a value could not be read, as a reason code rather than a sentence. */
export type SamlDecodeReason =
  /** Nothing was pasted. */
  | 'empty'
  /** Longer than this will parse. */
  | 'too-large'
  /** Not base64, or not text once decoded. */
  | 'not-base64'
  /** Decoded, but not well-formed XML. */
  | 'not-xml'
  /** Well-formed XML, but not a SAML response or assertion. */
  | 'not-saml';

/** One attribute the assertion carries about the person signing in. */
export interface SamlAttribute {
  /** The attribute's name, as the IdP wrote it. */
  readonly name: string;
  /** Every value it carries. An attribute with several is normal, not an error. */
  readonly values: readonly string[];
}

/** The facts worth reading off an assertion. */
export interface SamlFacts {
  /** Who issued it. */
  readonly issuer: string | null;
  /** Where it was addressed — the ACS URL it is valid at. */
  readonly destination: string | null;
  /** Who it is for. A mismatch here is the classic audience error. */
  readonly audiences: readonly string[];
  /** The subject's name, as the service provider will read it. */
  readonly nameId: string | null;
  /** How that name is formatted, which the SP is usually particular about. */
  readonly nameIdFormat: string | null;
  /** Start of the validity window. */
  readonly notBefore: string | null;
  /** End of the validity window. */
  readonly notOnOrAfter: string | null;
  /** The attribute statement, in document order. */
  readonly attributes: readonly SamlAttribute[];
  /**
   * Whether a `Signature` element is present.
   *
   * Present is not valid. This says the assertion carries a signature, and says
   * nothing about whether it verifies — checking that needs the IdP's certificate,
   * which the panel does not have.
   */
  readonly hasSignature: boolean;
  /** The response-level status code, when the document carries one. */
  readonly statusCode: string | null;
}

/** A successfully read assertion. */
export interface DecodedSaml {
  readonly ok: true;
  /** The decoded XML, indented for reading. */
  readonly xml: string;
  /** The parsed document, for the tree view. */
  readonly document: XMLDocument;
  /** The extracted facts. */
  readonly facts: SamlFacts;
}

/** A value that could not be read, and why. */
export interface SamlDecodeFailure {
  readonly ok: false;
  readonly reason: SamlDecodeReason;
}

/** The outcome of reading a pasted value. */
export type SamlDecodeResult = DecodedSaml | SamlDecodeFailure;

/** Elements matching a local name, namespace-agnostic. */
function byLocalName(root: ParentNode, localName: string): Element[] {
  return Array.from(root.querySelectorAll('*')).filter(
    (element) => element.localName === localName,
  );
}

/** The trimmed text of the first element with this local name, or `null`. */
function textOf(root: ParentNode, localName: string): string | null {
  const [element] = byLocalName(root, localName);
  const text = element?.textContent?.trim();
  return text ? text : null;
}

/**
 * Base64-decode to a UTF-8 string.
 *
 * `atob` yields one byte per character, so a name with an accent in it comes back
 * mangled unless the bytes are re-read as UTF-8. That is exactly the field an
 * admin is squinting at, so the extra step is not optional.
 *
 * @param value - The base64 payload, whitespace tolerated.
 * @returns The decoded text, or `null` when the value is not base64.
 */
function decodeBase64(value: string): string | null {
  try {
    const binary = atob(value.replace(/\s+/g, ''));
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    return null;
  }
}

/** Indent an XML document so it can be read rather than scrolled. */
function prettyPrint(node: Node, depth = 0): string {
  const indent = '  '.repeat(depth);

  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent?.trim() ?? '';
    return text ? `${indent}${text}\n` : '';
  }

  if (node.nodeType !== Node.ELEMENT_NODE) return '';

  const element = node as Element;
  const attributes = Array.from(element.attributes)
    .map((attribute) => ` ${attribute.name}="${attribute.value}"`)
    .join('');
  const children = Array.from(element.childNodes)
    .map((child) => prettyPrint(child, depth + 1))
    .join('');

  if (!children) return `${indent}<${element.nodeName}${attributes}/>\n`;
  return `${indent}<${element.nodeName}${attributes}>\n${children}${indent}</${element.nodeName}>\n`;
}

/**
 * Read the facts off a parsed document.
 *
 * @param document - A parsed SAML response or assertion.
 */
function extractFacts(document: XMLDocument): SamlFacts {
  const root = document.documentElement;

  const [subject] = byLocalName(root, 'Subject');
  const [nameIdElement] = subject ? byLocalName(subject, 'NameID') : byLocalName(root, 'NameID');

  const [conditions] = byLocalName(root, 'Conditions');
  const [statusCodeElement] = byLocalName(root, 'StatusCode');

  return {
    issuer: textOf(root, 'Issuer'),
    destination: root.getAttribute('Destination'),
    audiences: byLocalName(root, 'Audience')
      .map((element) => element.textContent?.trim() ?? '')
      .filter((value) => value.length > 0),
    nameId: nameIdElement?.textContent?.trim() || null,
    nameIdFormat: nameIdElement?.getAttribute('Format') ?? null,
    notBefore: conditions?.getAttribute('NotBefore') ?? null,
    notOnOrAfter: conditions?.getAttribute('NotOnOrAfter') ?? null,
    attributes: byLocalName(root, 'Attribute').map((element) => ({
      name: element.getAttribute('Name') ?? element.getAttribute('FriendlyName') ?? '',
      values: byLocalName(element, 'AttributeValue').map(
        (value) => value.textContent?.trim() ?? '',
      ),
    })),
    hasSignature: byLocalName(root, 'Signature').length > 0,
    statusCode: statusCodeElement?.getAttribute('Value') ?? null,
  };
}

/**
 * Decode and read a base64 `SAMLResponse`.
 *
 * @param value - The base64 payload, as copied out of the browser's network tab
 *   or returned by the content script.
 * @returns The facts and the document, or a reason code.
 * @example
 * ```ts
 * const result = decodeSamlResponse(pasted);
 * if (result.ok) console.log(result.facts.audiences);
 * ```
 */
export function decodeSamlResponse(value: string): SamlDecodeResult {
  const trimmed = value.trim();
  if (trimmed.length === 0) return { ok: false, reason: 'empty' };
  if (trimmed.length > MAX_INPUT_LENGTH) return { ok: false, reason: 'too-large' };

  // A value copied out of a form post is often percent-encoded on the way.
  const candidate = trimmed.includes('%') ? safeDecodeUri(trimmed) : trimmed;

  const xml = decodeBase64(candidate);
  if (xml === null) return { ok: false, reason: 'not-base64' };
  if (xml.length > MAX_DOCUMENT_LENGTH) return { ok: false, reason: 'too-large' };

  const document = new DOMParser().parseFromString(xml, 'text/xml');
  if (document.getElementsByTagName('parsererror').length > 0 || !document.documentElement) {
    return { ok: false, reason: 'not-xml' };
  }

  const rootName = document.documentElement.localName;
  if (rootName !== 'Response' && rootName !== 'Assertion') {
    return { ok: false, reason: 'not-saml' };
  }

  return {
    ok: true,
    xml: prettyPrint(document.documentElement).trimEnd(),
    document,
    facts: extractFacts(document),
  };
}

/** Percent-decode without throwing on a value that only looked encoded. */
function safeDecodeUri(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
