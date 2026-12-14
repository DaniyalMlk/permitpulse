export function validEmail(value) {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(value || "").trim().toLowerCase());
}

export function passwordProblem(value) {
  const password = String(value || "");
  if (!password) return "Password is required.";
  if (password.length > 128) return "Use a shorter password.";
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return "Password must be at least 8 characters and include a letter and a number.";
  }
  return "";
}
