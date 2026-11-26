/**
 * Marcas combinantes que puede dejar sueltas la descomposición NFD. Solo el
 * bloque general: el resto cuenta como separador, igual que antes del cambio.
 */
const isCombiningMark = (code: number): boolean =>
  code >= 0x0300 && code <= 0x036f;

const isAsciiDigit = (code: number): boolean => code >= 0x30 && code <= 0x39;

const isAsciiUpper = (code: number): boolean => code >= 0x41 && code <= 0x5a;

const isAsciiLetter = (code: number): boolean =>
  isAsciiUpper(code) || (code >= 0x61 && code <= 0x7a);

/** Pliega un carácter no ASCII a su letra base: "á" queda "a", "Ñ" queda "N". */
const foldChar = (char: string): string => [...char.normalize("NFD")][0] ?? "";

/**
 * Deriva la llave de un atributo desde el nombre de su clasificación en un solo
 * recorrido: minúsculas, sin acentos y camelCase. "Marca" queda "marca",
 * "Peso neto" queda "pesoNeto" y "Tamaño" queda "tamano".
 */
export const attributeKey = (name: string): string => {
  let key = "";
  let atWordStart = true;
  let firstWordDone = false;

  for (const char of name) {
    const code = char.codePointAt(0) ?? 0;

    if (isCombiningMark(code)) {
      continue;
    }

    const base = code < 0x80 ? char : foldChar(char);
    const baseCode = base.charCodeAt(0);
    const isAlphanumeric =
      base.length === 1 && (isAsciiLetter(baseCode) || isAsciiDigit(baseCode));

    if (!isAlphanumeric) {
      if (!atWordStart) {
        atWordStart = true;
        firstWordDone = true;
      }

      continue;
    }

    const startsWord = atWordStart;
    atWordStart = false;

    if (isAsciiDigit(baseCode)) {
      key += base;

      continue;
    }

    const lower = isAsciiUpper(baseCode) ? baseCode + 0x20 : baseCode;

    key += String.fromCharCode(
      startsWord && firstWordDone ? lower - 0x20 : lower,
    );
  }

  return key;
};
