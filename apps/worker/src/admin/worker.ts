// Entry point of the admin Worker (wrangler.admin.jsonc). It shares the D1 database and reaches the
// rooms through a cross-script binding to the main Worker's DraftRoom class.
import { adminApp } from './app';

export default { fetch: adminApp.fetch } satisfies ExportedHandler<Env>;
