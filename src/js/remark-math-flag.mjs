// Remark plugin: runs after remark-math and marks posts that contain math, so the layout
// can load the KaTeX stylesheet only where it is needed (frontmatter.math === true).
const hasMath = (node) =>
    node.type === "math" || node.type === "inlineMath" || (node.children ?? []).some(hasMath);

export default function remarkMathFlag() {
    return (tree, file) => {
        if (!hasMath(tree)) return;
        file.data.astro ??= {};
        file.data.astro.frontmatter ??= {};
        file.data.astro.frontmatter.math = true;
    };
}
