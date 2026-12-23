module.exports = async function fixture() {
  const bytes = await require('sharp')('dist/icon.png')
    .resize(96, 96)
    .gif()
    .toBuffer()
  const response = (query) =>
    JSON.stringify({
      data: [
        {
          id: 'test-1',
          title: 'Gnode ' + (query || 'trending'),
          url: 'https://media.gifsnap.com/gifs/test-1.gif',
        },
      ],
      pagination: { has_next: false },
    })
  return { bytes, response }
}
