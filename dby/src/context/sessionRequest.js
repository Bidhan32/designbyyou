// A failed request is not evidence that the stored session has expired.
export async function requestSession(api, storage) {
  const token = storage.getItem("dby:csrf");
  if (!token) return null;
  try {
    const { data } = await api.get("/auth/me");
    if (storage.getItem("dby:csrf") !== token) return undefined;
    if (data?.status !== "success" || !data?.data?.id) {
      throw new Error("Unable to validate the session response.");
    }
    storage.setItem("user", JSON.stringify(data.data));
    return data.data;
  } catch (error) {
    if (storage.getItem("dby:csrf") !== token) return undefined;
    if (error.response?.status === 401 ||
        (error.response?.status === 403 && ["ACCOUNT_SUSPENDED","SESSION_MISMATCH"].includes(error.response?.data?.code))) {
      storage.removeItem("dby:csrf");
      storage.removeItem("user");
      return null;
    }
    throw error;
  }
}
