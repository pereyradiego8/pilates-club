export class TermsVersionChangedError extends Error {
  constructor() {
    super("Los Términos y Condiciones se actualizaron. Revisá y aceptá la versión vigente para continuar.");
  }
}
