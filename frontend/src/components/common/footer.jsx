import { Box, VStack, HStack, Text, Link, Divider } from "@chakra-ui/react";
import { ROUTES } from "../../config/routes";
const Footer = () => {
  return (
    <Box
      as="footer"
      py={4}
      bg="white"
      borderTop="1px solid"
      borderColor="gray.200"
    >
      <VStack spacing={2} textAlign="center">
        <Text px={6} fontSize="16px" fontWeight="600">
          © SEVEN SEAS TECHNOLOGIES INC {new Date().getFullYear()}
        </Text>
        <Divider borderBottomWidth="2px" />
        <HStack
          px={6}
          spacing={4}
          justify="center"
          wrap="wrap"
          fontWeight="600"
          color="black"
        >
          <Link href={ROUTES.ABOUT} fontSize="sm">
            About AI Accelerator
          </Link>
          <Link href="/contact-us" fontSize="sm">
            Contact Us
          </Link>
          <Link href="#" fontSize="sm">
            Privacy Policy
          </Link>
          <Link href="#" fontSize="sm">
            Terms of Service
          </Link>
        </HStack>
      </VStack>
    </Box>
  );
};

export default Footer;