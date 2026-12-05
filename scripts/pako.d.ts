// pako 1.0.11 ships no types; the build uses only raw deflate (scripts/build-tide-checker.ts).
declare module "pako" {
  const pako: { deflateRaw(data: Uint8Array, options?: { level?: number }): Uint8Array };
  export default pako;
}
