import AsyncStorage from "@react-native-async-storage/async-storage";

export interface RyvvEmergencyContact {
  id: string;
  name: string;
  phone: string;
}

const STORAGE_KEY = "@ryvv/emergency_contacts_v1";

export async function loadEmergencyContacts(): Promise<RyvvEmergencyContact[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is RyvvEmergencyContact =>
        Boolean(item) &&
        typeof item.id === "string" &&
        typeof item.name === "string" &&
        typeof item.phone === "string"
    );
  } catch {
    return [];
  }
}

export async function saveEmergencyContacts(
  contacts: RyvvEmergencyContact[]
): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(contacts.slice(0, 5)));
  } catch {
    // ignore storage write failures
  }
}
