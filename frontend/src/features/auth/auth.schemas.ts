import { z } from "zod";

const email = z
  .string()
  .trim()
  .min(1, "Vui lòng nhập email")
  .max(254, "Email quá dài")
  .pipe(z.email("Email không hợp lệ"));

/** Sign-in: the server checks the password, so only require it. */
export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Vui lòng nhập mật khẩu"),
});

/** Sign-up (F01): password ≥ 8 characters (contracts → Credentials: 8–128). */
export const signupSchema = z.object({
  email,
  password: z.string().min(8, "Mật khẩu cần ít nhất 8 ký tự").max(128, "Mật khẩu tối đa 128 ký tự"),
});

export type Credentials = z.infer<typeof signupSchema>;
