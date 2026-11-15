// Build-time stand-in for d3's svg.append(): collects SVG elements in draw order so an
// .astro diagram can keep its helper-style drawing code and render the list as static markup:
//   {els.map(({ tag: Tag, attrs, text }) => <Tag {...attrs}>{text}</Tag>)}
export const createSvg = () => {
    const els = []
    const append = (tag, attrs = {}, text = undefined) => {
        const el = { tag, attrs, text }
        els.push(el)
        return el
    }
    return { els, append }
}
