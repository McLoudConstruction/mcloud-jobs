// A property's address, in the shape a job keeps it. Pure.
const text = v => String(v || '').trim();

export const PROPERTY_ADDRESS_COLUMNS = 'id, property_name, property_street, property_unit, property_city, property_state, property_zip';

export function addressFromProperty(property) {
  return {
    project_street: text(property?.property_street),
    project_unit: text(property?.property_unit),
    project_city: text(property?.property_city),
    project_state: text(property?.property_state),
    project_zip: text(property?.property_zip),
  };
}

// What linking a property changes on a job that has no address yet. A job that
// already has one keeps it, and a unit typed on the job is not lost.
export function linkPropertyPatch(job, property) {
  const patch = { property_id: property.id };
  if (!text(job?.property_name) && text(property.property_name)) patch.property_name = text(property.property_name);
  if (text(job?.project_street) || text(job?.project_address)) return patch;
  const address = addressFromProperty(property);
  if (!address.project_street) return patch;
  for (const [key, value] of Object.entries(address)) if (value) patch[key] = value;
  if (text(job?.project_unit)) patch.project_unit = text(job.project_unit);
  return patch;
}
