import { View } from "react-native";
import { T } from "@/ui/kit";
import type { FormCameraProps } from "./types";

/** Web / preview fallback: pose detection needs the native iOS or Android app. */
export function FormCamera(_: FormCameraProps) {
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24, backgroundColor: "#111" }}>
      <T c="#fff" center>The camera form assistant runs only in the iPhone and Android app.</T>
    </View>
  );
}

export const formCameraAvailable = false;
