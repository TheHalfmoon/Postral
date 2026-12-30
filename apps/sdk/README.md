# Postral Node SDK

Build the private workspace package with `pnpm --dir apps/sdk run build`.
The default API origin is `http://localhost:3000`. Pass the origin of your own
backend as the second argument when deployed elsewhere.

```typescript
import Postral from '@postral/node';
const client = new Postral(apiKey, apiOrigin);
```

- `post(posts: CreatePostDto)` - Schedule a post to Postral
- `postList(filters: GetPostsDto)` - Get a list of posts
- `upload(file: Buffer, extension: string)` - Upload a file to Postral
- `integrations()` - Get a list of connected channels
- `deletePost(id: string)` - Delete a post by ID
