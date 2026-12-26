
type Validator = {
  (value: unknown): boolean;
  errors: readonly { instancePath: string; keyword: string; message?: string }[] | null;
};
declare const validators: { event: Validator; facets: ReadonlyMap<string, Validator> };
export default validators;
