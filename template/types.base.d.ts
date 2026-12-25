// From the react-service template: change the template, not this copy.
// The data these two read from outside is unknown here, and any in TypeScript's own types, so that
// tsc fails code that gives the data a type without a check. TypeScript merges each declaration
// into its own and tries this one first. The rules of eslint.base.js alone would pass a response:
// no-unsafe-return skips a Promise<any> that a function without async returns.
interface JSON {
  parse(text: string, reviver?: (this: any, key: string, value: any) => any): unknown;
}

interface Body {
  json(): Promise<unknown>;
}
