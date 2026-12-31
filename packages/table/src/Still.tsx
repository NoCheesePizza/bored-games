import { useLayoutEffect, useRef, type ReactNode } from "react";
import { BufferAttribute, Color, Group, Matrix4, Mesh, MeshStandardMaterial, type BufferGeometry } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * Something built from many shapes that never change, such as a building. They are melted together, so that
 * phones can draw them quickly. Pictures and glowing parts inside are left alone, and may still change.
 */
export function Still({ children }: { children: ReactNode }) {
  const parts = useRef<Group>(null);
  const melted = useRef<Group>(null);
  useLayoutEffect(() => {
    const [from, to] = [parts.current!, melted.current!];
    from.updateWorldMatrix(true, true);
    const back = new Matrix4().copy(from.matrixWorld).invert();
    const alike = new Map<string, { first: Mesh; shapes: BufferGeometry[]; meshes: Mesh[] }>();
    from.traverse((mesh) => {
      if (!(mesh instanceof Mesh) || !(mesh.material instanceof MeshStandardMaterial)) return;
      const m = mesh.material;
      if (m.map || m.transparent || m.emissive.getHex() !== 0) return;
      const source = mesh.geometry as BufferGeometry;
      const shape = source.index ? source.toNonIndexed() : source.clone();
      for (const name of Object.keys(shape.attributes)) if (name !== "position" && name !== "normal") shape.deleteAttribute(name);
      shape.applyMatrix4(new Matrix4().multiplyMatrices(back, mesh.matrixWorld));
      const count = shape.attributes.position!.count;
      const paint = new Float32Array(count * 3);
      for (let i = 0; i < count; ++i) m.color.toArray(paint, i * 3);
      shape.setAttribute("color", new BufferAttribute(paint, 3));
      const key = [m.roughness, m.metalness, m.flatShading, m.side, mesh.castShadow, mesh.receiveShadow].join();
      const group = alike.get(key) ?? { first: mesh as Mesh, shapes: [] as BufferGeometry[], meshes: [] as Mesh[] };
      group.shapes.push(shape);
      group.meshes.push(mesh);
      alike.set(key, group);
    });
    const made = [...alike.values()].map(({ first, shapes, meshes }) => {
      const material = (first.material as MeshStandardMaterial).clone();
      material.color = new Color("#ffffff");
      material.vertexColors = true;
      const whole = new Mesh(mergeGeometries(shapes), material);
      whole.castShadow = first.castShadow;
      whole.receiveShadow = first.receiveShadow;
      for (const shape of shapes) shape.dispose();
      for (const mesh of meshes) mesh.visible = false;
      to.add(whole);
      return { whole, meshes };
    });
    return () => {
      for (const { whole, meshes } of made) {
        to.remove(whole);
        whole.geometry.dispose();
        whole.material.dispose();
        for (const mesh of meshes) mesh.visible = true;
      }
    };
  }, []);
  return (
    <>
      <group ref={parts}>{children}</group>
      <group ref={melted} />
    </>
  );
}
