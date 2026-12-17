export interface ContentCfg {
  path: string;
  table: string;
  subjectType: string;
  titleField: "title" | "name";
  fields: string[];
  requiredFields?: string[];
  orderBy: string;
  orderAsc: boolean;
}
