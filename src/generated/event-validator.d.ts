
declare const validateEvent: {
  (value: unknown): boolean;
  errors: readonly { instancePath: string; keyword: string; message?: string }[] | null;
};
export default validateEvent;
