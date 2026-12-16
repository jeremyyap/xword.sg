import { format, parseISO } from "date-fns";

export const humanDate = (date: string) => format(parseISO(date), "d MMM yyyy");
