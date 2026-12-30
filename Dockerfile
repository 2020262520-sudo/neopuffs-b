FROM node:lts

WORKDIR /src

# Copy package files
COPY package*.json ./

# Install dependencies
RUN yarn install

# Copy everything else
COPY . .

# Generate Prisma Client
RUN npx prisma generate

# Build
RUN npm run build

# Expose port
EXPOSE 7881

# Start
CMD ["npm", "run", "start:dev"]