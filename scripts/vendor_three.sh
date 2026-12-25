#!/usr/bin/env bash
# Rebuild dist/vendor/three-0.188.0.min.js: only the parts of three.js the workshop uses, from the pinned npm release.
# Development only. Hearth itself never downloads this.
set -euo pipefail
cd "$(dirname "$0")/.."
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
( cd "$work" && npm init -y >/dev/null && npm install --silent three@0.188.0 esbuild@0.25 )
cat > "$work/entry.js" <<'JS'
export {
  AdditiveBlending, AmbientLight, BackSide, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CircleGeometry, Color,
  CylinderGeometry, DirectionalLight, DoubleSide, ExtrudeGeometry, Float32BufferAttribute, FrontSide, Group, HemisphereLight, LatheGeometry, Mesh, MeshBasicMaterial,
  MeshPhysicalMaterial, MeshStandardMaterial, DepthTexture, HalfFloatType, LinearFilter, Matrix4, MultiplyBlending, NoBlending, NoColorSpace, OrthographicCamera, ShaderMaterial, UnsignedIntType, WebGLRenderTarget, Path, PCFShadowMap, PCFSoftShadowMap, PerspectiveCamera, Plane, PlaneGeometry, PMREMGenerator,
  PointLight, Points, PointsMaterial, RepeatWrapping, Scene, Shape, SphereGeometry, SpotLight, Sprite, SpriteMaterial, SRGBColorSpace, TextureLoader, TorusGeometry,
  Vector2, Vector3, WebGLRenderer, REVISION
} from 'three';
export { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
JS
"$work/node_modules/.bin/esbuild" "$work/entry.js" --bundle --format=esm --minify --outfile=dist/vendor/three-0.188.0.min.js \
  --banner:js="/*! three.js 0.188.0 | Copyright 2010-2026 three.js authors | MIT, see three-LICENSE.txt | bundled by scripts/vendor_three.sh */"
cp "$work/node_modules/three/LICENSE" dist/vendor/three-LICENSE.txt
