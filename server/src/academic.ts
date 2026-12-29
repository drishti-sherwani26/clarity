import { planner, empty } from "../../src/lib/academic";
import { Academic, type Owner } from "./models";
export { Academic };
export async function academicData(userId: Owner) {
  const record = await Academic.findOne({ userId }).lean();
  return record ? planner.parse(record.data) : empty;
}
