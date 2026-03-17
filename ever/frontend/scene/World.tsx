import { OrbitControls, Stage, Center } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { Lights } from "./components/environment/Lights";

export default function World() {
    // 1. 프레임마다 실행될 애니메이션 로직 (선택 사항)
    useFrame(() => {});

    return (
        <>
            {/* 2. 환경 설정: 배경색, 조명, 컨트롤러 */}
            <OrbitControls
                makeDefault
                minPolarAngle={0}
                maxPolarAngle={Math.PI / 1.75}
            />
            <Lights />

            {/* 3. 무대 설정: 그림자, 반사, 자동 배치 등을 도와주는 Drei의 Stage */}
            <Stage
                intensity={0.5}
                environment="city"
                shadows={{ type: "contact", opacity: 0.2 }}
            >
                <Center>{/* 4. 실제 3D 오브젝트 */}</Center>
            </Stage>
        </>
    );
}
